import bcrypt from "bcryptjs";
import pool from "../../config/db.js";
import jwt from "jsonwebtoken";
import { randomInt } from "node:crypto";
import { generateUniqueSlug } from "../../utils/generate_unique_slug.js";
import { send_otp_email } from "../../utils/send_otp_email.js";
import { sent_welcome_email } from "../../utils/sent_welcome_email.js";

export const user_login = async (req, res) => {
  const { email, password } = req.body || {};
  try {
    if (
      typeof email !== "string" ||
      email.length > 255 ||
      !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email) ||
      typeof password !== "string" ||
      !password ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid email or password." });
    }

    const result = await pool.query(
      `SELECT
      u.id,
      u.organization_id,
      u.branch_id,
      u.email,
      u.password_hash,
      u.status,
      u.role,
      u.email_verified, u.session_version,
      o.status AS organization_status,
      b.status AS branch_status
   FROM users u
   JOIN organizations o ON o.id = u.organization_id
   LEFT JOIN branches b ON b.id = u.branch_id
     AND b.organization_id = u.organization_id
   WHERE LOWER(u.email) = LOWER($1)

   LIMIT 1`,
      [email],
    );
    const user = result.rows[0];

    if (
      result.rowCount !== 1 ||
      !(await bcrypt.compare(password, user.password_hash))
    ) {
      return res
        .status(401)
        .json({ success: false, message: "Invalid email or password." });
    }

    if (user.email_verified !== true) {
      return res.status(403).json({
        success: false,
        message: "Please verify your email.",
      });
    }

    if (user.organization_status !== "active") {
      return res.status(403).json({
        success: false,
        message: "Your organization is inactive.",
      });
    }

    if (user.status !== "active") {
      return res.status(403).json({
        success: false,
        message: "Your account is inactive.",
      });
    }

    if (user.branch_id && user.branch_status !== "active") {
      return res.status(403).json({
        success: false,
        message: "Your branch is inactive.",
      });
    }

    await pool.query("UPDATE users SET last_login_at = NOW() WHERE id = $1", [
      user.id,
    ]);

    const token = jwt.sign(
      { id: user.id, type: "organization_user", version: user.session_version },
      process.env.JWT_SECRET,
      {
        algorithm: "HS256",
        subject: user.id,
        expiresIn: "1d",
      },
    );

    res.cookie("user_token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: 24 * 60 * 60 * 1000, // 1 day
    });

    return res.status(200).json({
      success: true,
      message: "User authenticated successfully.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const user_logout = async (req, res) => {
  try {
    await pool.query(
      "UPDATE users SET session_version = session_version + 1 WHERE id = $1",
      [req.user.id],
    );
    res.clearCookie("user_token", {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: "/",
    });
    return res.status(200).json({
      success: true,
      message: "user logout successful.",
    });
  } catch {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_user_profile = async (req, res) => {
  const user_id = req.user.id;
  const { password, name, password_hash, phone, designation } = req.body || {};

  try {
    if (
      typeof password !== "string" ||
      !password ||
      Buffer.byteLength(password) > 72
    ) {
      return res.status(400).json({
        success: false,
        message: "Current password is required and must be a string.",
      });
    }

    if (
      (name !== undefined && typeof name !== "string") ||
      (password_hash !== undefined && typeof password_hash !== "string") ||
      (phone !== undefined && typeof phone !== "string") ||
      (designation !== undefined && typeof designation !== "string")
    ) {
      return res.status(400).json({
        success: false,
        message: "Profile fields must be strings.",
      });
    }

    const updated_name = name?.trim() || null;
    const updated_phone = phone?.trim() || null;
    const updated_designation = designation?.trim() || null;

    const new_password = password_hash?.trim() ? password_hash : null;

    if (
      !updated_name &&
      !new_password &&
      !updated_phone &&
      !updated_designation
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide at least one field to update.",
      });
    }

    if (
      (updated_name && updated_name.length > 150) ||
      (updated_designation && updated_designation.length > 100)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Name and designation must be at most 150 and 100 characters respectively.",
      });
    }

    if (phone && !/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({
        success: false,
        message: "Please enter valid phone.",
      });
    }

    if (
      new_password &&
      (Buffer.byteLength(new_password, "utf8") > 72 ||
        !/^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(new_password))
    ) {
      return res.status(400).json({
        success: false,
        message:
          "New password must contain at least 8 characters, one uppercase letter, one number and one special character, and fit within 72 bytes.",
      });
    }

    const user = await pool.query(
      `SELECT password_hash FROM users WHERE id = $1 AND status = 'active'`,
      [user_id],
    );

    if (user.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Active user not found.",
      });
    }

    const current_password_hash = user.rows[0].password_hash;

    if (!(await bcrypt.compare(password, current_password_hash))) {
      return res.status(403).json({
        success: false,
        message: "Current password is incorrect.",
      });
    }

    let hashed_password = null;

    if (new_password) {
      const salt_rounds = Number(process.env.SALT_ROUNDS);

      if (
        !Number.isInteger(salt_rounds) ||
        salt_rounds < 4 ||
        salt_rounds > 31
      ) {
        return res.status(500).json({
          success: false,
          message: "Internal server error.",
        });
      }

      hashed_password = await bcrypt.hash(new_password, salt_rounds);
    }

    const slug = updated_name
      ? await generateUniqueSlug({
          name: updated_name,
          table: "users",
          organization_id: req.user.organization_id,
        })
      : null;

    const updated_user = await pool.query(
      `UPDATE users
       SET name = COALESCE($1, name),
           slug = COALESCE($2, slug),
           password_hash = COALESCE($3, password_hash),
           phone = COALESCE($4, phone),
           session_version = session_version + CASE WHEN $3::text IS NULL THEN 0 ELSE 1 END,
           designation = COALESCE($5, designation),
           updated_at = NOW()
       WHERE id = $6 AND password_hash = $7 AND status = 'active'
       RETURNING id, name, slug, phone, designation, updated_at`,
      [
        updated_name,
        slug,
        hashed_password,
        updated_phone,
        updated_designation,
        user_id,
        current_password_hash,
      ],
    );

    if (updated_user.rowCount === 0) {
      return res.status(409).json({
        success: false,
        message: "Your account changed during the request. Please try again.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "User profile updated successfully.",
      data: updated_user.rows[0],
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const update_email = async (req, res) => {
  const { new_email, password } = req.body || {};
  const user = req.user;

  try {
    const email =
      typeof new_email === "string" ? new_email.trim().toLowerCase() : "";

    if (
      typeof email !== "string" ||
      email.length > 255 ||
      !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid new email address.",
      });
    }
    if (email === user.email.toLowerCase()) {
      return res.status(400).json({
        success: false,
        message: "New email must be different from the current email.",
      });
    }
    if (
      typeof password !== "string" ||
      !password ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Current password is required." });
    }

    const account = await pool.query(
      "SELECT password_hash FROM users WHERE id = $1 AND status = 'active'",
      [user.id],
    );
    const hash = account.rows[0]?.password_hash;
    if (!hash || !(await bcrypt.compare(password, hash))) {
      return res
        .status(403)
        .json({ success: false, message: "Current password is incorrect." });
    }
    const existing = await pool.query(
      "SELECT id FROM users WHERE LOWER(email) = $1",
      [email],
    );
    if (existing.rowCount) {
      return res
        .status(409)
        .json({ success: false, message: "Email is already in use." });
    }
    const updated = await pool.query(
      `UPDATE users SET email = $1, email_verified = false, session_version = session_version + 1, updated_at = NOW()
       WHERE id = $2 AND email = $3 AND password_hash = $4 AND status = 'active'`,
      [email, user.id, user.email, hash],
    );
    if (!updated.rowCount) {
      return res.status(409).json({
        success: false,
        message: "Account changed during the request.",
      });
    }
    res.clearCookie("user_token", {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: "/",
    });
    return res.status(200).json({
      success: true,
      message: "Email updated. Verify your new email before signing in.",
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const sent_email_verification_otp = async (req, res) => {
  const { email, type } = req.body || {};

  try {
    if (
      typeof email !== "string" ||
      email.length > 255 ||
      !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }
    if (!["verify", "reset"].includes(type)) {
      return res.status(400).json({
        success: false,
        message: "Type must be verify or reset.",
      });
    }
    const user_data = await pool.query(
      `SELECT u.id, u.name, u.email, u.email_verified, o.name AS organization_name
     FROM users u
     JOIN organizations o ON o.id = u.organization_id
     WHERE u.email = $1`,
      [email],
    );
    const user = user_data.rows[0];
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found." });
    }
    if (type === "verify" && user.email_verified) {
      return res
        .status(409)
        .json({ success: false, message: "User email is already verified." });
    }

    if (user) {
      await pool.query(`DELETE FROM user_otps WHERE user_id = $1`, [user.id]);

      const salt_rounds = Number(process.env.SALT_ROUNDS);
      const otp = randomInt(100000, 1000000).toString();
      const otp_hash = await bcrypt.hash(otp, salt_rounds);

      await pool.query(
        `INSERT INTO user_otps (user_id, otp_hash, expires_at, purpose, email) VALUES ($1, $2, NOW() + INTERVAL '10 minutes', $3, $4)`,
        [user.id, otp_hash, type, user.email],
      );

      await send_otp_email({
        email: user.email,
        otp,
        subject:
          type === "verify"
            ? "Verify your email address"
            : "Reset your password",
        heading:
          type === "verify" ? "Verify your email" : "Reset your password",
        expires_in_minutes: 10,
      });
    }

    return res.status(201).json({
      success: true,
      message: "A 6 digit OTP has been sent to your email.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  }
};

export const verify_user_email = async (req, res) => {
  const { otp, email, type } = req.body;
  try {
    if (
      typeof email !== "string" ||
      email.length > 255 ||
      !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }
    if (!["verify", "reset"].includes(type)) {
      return res.status(400).json({
        success: false,
        message: "Type must be verify or reset.",
      });
    }
    if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid 6 digit OTP." });
    }
    const user_data = await pool.query(
      `SELECT * FROM users WHERE email = $1 AND status = 'active'`,
      [email],
    );

    if (user_data.rowCount == 0) {
      return res.status(404).json({
        success: false,
        message: "Invalid Or Expired OTP.",
      });
    }
    const user = user_data.rows[0];

    const otp_data = await pool.query(
      `SELECT * FROM user_otps WHERE user_id = $1 AND purpose = $2 AND email = $3 AND expires_at > NOW()`,
      [user.id, type, user.email],
    );

    if (otp_data.rowCount == 0) {
      return res.status(404).json({
        success: false,
        message: "Invalid Or Expired OTP.",
      });
    }

    const valid_otp = await bcrypt.compare(otp, otp_data.rows[0].otp_hash);

    if (!valid_otp) {
      return res.status(404).json({
        success: false,
        message: "Invalid Or Expired OTP.",
      });
    }

    const consumed = await pool.query(
      "DELETE FROM user_otps WHERE user_id = $1 AND otp_hash = $2 AND expires_at > NOW()",
      [user.id, otp_data.rows[0].otp_hash],
    );
    if (!consumed.rowCount) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid or expired OTP." });
    }
    let reset_token;

    if (type === "verify") {
      await pool.query(
        `UPDATE users SET email_verified = true WHERE id = $1 AND email = $2`,
        [user.id, user.email],
      );
    } else {
      reset_token = jwt.sign(
        {
          id: user.id,
          purpose: "user_password_reset",
          version: user.session_version,
        },
        process.env.JWT_SECRET,
        { expiresIn: "10m" },
      );
    }

    return res.status(200).json({
      success: true,
      message: "OTP has been verified successfully.",
      reset_token,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const reset_user_password = async (req, res) => {
  const { reset_token, password } = req.body;

  try {
    if (
      typeof reset_token !== "string" ||
      typeof password !== "string" ||
      Buffer.byteLength(password) > 72 ||
      !/^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(password)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid token or password.",
      });
    }

    let decoded;

    try {
      decoded = jwt.verify(reset_token, process.env.JWT_SECRET, {
        algorithms: ["HS256"],
      });
    } catch {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired reset token.",
      });
    }

    if (decoded.purpose !== "user_password_reset" || !decoded.id) {
      return res.status(403).json({
        success: false,
        message: "Invalid reset token.",
      });
    }

    const password_hash = await bcrypt.hash(
      password,
      Number(process.env.SALT_ROUNDS),
    );

    const { rowCount } = await pool.query(
      `UPDATE users
       SET password_hash = $1, session_version = session_version + 1, updated_at = NOW() WHERE id = $2 AND session_version = $3 AND status = 'active'`,
      [password_hash, decoded.id, decoded.version],
    );

    if (!rowCount) {
      return res.status(400).json({
        success: false,
        message: "Invalid or already used reset token.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Password reset successfully.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  }
};

export const list_user_profile = async (req, res) => {
  const id = req.user.id;
  try {
    const user = await pool.query(
      `SELECT id, name, email, phone, branch_id, role, designation, status, last_login_at
       FROM users WHERE id = $1 AND status = 'active'`,
      [id],
    );
    if (user.rowCount == 0) {
      return res
        .status(404)
        .json({ success: false, message: "user not found." });
    }

    return res.status(200).json({
      message: "User profile fetched successfully.",
      success: true,
      data: {
        ...user.rows[0],
        permissions: (
          await pool.query(
            `SELECT DISTINCT p.id, p.module, p.action
           FROM permissions p JOIN user_permissions up ON up.permission_id = p.id
           WHERE up.user_id = $1 AND p.organization_id = $2`,
            [id, req.user.organization_id],
          )
        ).rows,
      },
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

// Employee creation accepts permission IDs from the current organization.
export const list_permissions = async (req, res) => {
  const { rows } = await pool.query(
    "SELECT id, module, action FROM permissions WHERE organization_id = $1 ORDER BY module, action",
    [req.user.organization_id],
  );
  return res.json({ success: true, data: rows });
};

export const create_permission = async (req, res) => {
  const { module, action, description } = req.body;
  const { organization_id } = req.user;
  try {
    if (
      !module ||
      ![
        "hotels",
        "clients",
        "destinations",
        "quaries",
        "transports",
        "policies",
        "terms",
        "payments",
        "users",
        "organization, branches",
        "invoices",
        "permissions",
      ].includes(module)
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid module." });
    }
    if (!action || !["create", "read", "update", "delete"].includes(action)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid actions." });
    }

    const permission = await pool.query(
      `SELECT id FROM permissions WHERE module = $1 AND action = $2 AND organization_id = $3`,
      [module, action, organization_id],
    );

    if (permission.rowCount != 0) {
      return res
        .status(400)
        .json({ success: false, message: "Combination already exists." });
    }

    const { rows } = await pool.query(
      `INSERT INTO permissions (module, action, description,organization_id ) VALUES ( $1, $2, $3, $4) RETURNING *`,
      [module, action, description || null, organization_id],
    );

    return res.status(201).json({
      success: true,
      message: "Permission created successfully.",
      data: rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const delete_permission = async (req, res) => {
  const { organization_id } = req.user;
  const permission_id = req.params.id;
  try {
    await pool.query(
      `DELETE FROM permissions WHERE id = $1 AND organization_id = $2`,
      [permission_id, organization_id],
    );

    return res.status(200).json({
      success: true,
      message: "Permission deleted successfully.",
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

// permission required

export const create_user = async (req, res) => {
  const {
    branch_id,
    name,
    email,
    phone,
    password_hash,
    role,
    designation,
    permissions,
  } = req.body;
  const organization_id = req.user.organization_id;

  let db;
  try {
    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 150 ||
      !email ||
      !password_hash ||
      !role ||
      !Array.isArray(permissions) ||
      !permissions.length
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
    if (branch_id) {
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
    if (
      !["admin", "user", "sales", "service", "accounts", "etc"].includes(role)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Role must be between admin, user, sales, service, accounts, etc.",
      });
    }
    if (
      !Array.isArray(permissions) ||
      !permissions.length ||
      !permissions.every(
        (id) =>
          typeof id === "string" &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            id,
          ),
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid permission IDs.",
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
      "SELECT id, name FROM organizations WHERE id = $1 AND status = 'active'",
      [organization_id],
    );
    const branch =
      branch_id &&
      (await pool.query(
        "SELECT id FROM branches WHERE id = $1 AND organization_id = $2 AND status = 'active'",
        [branch_id, organization_id],
      ));
    if (!organization.rowCount || (branch_id && !branch.rowCount)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid organization or branch." });
    }

    const permission = await pool.query(
      `SELECT id FROM permissions WHERE organization_id = $1 AND id = ANY($2::UUID[])`,
      [organization_id, permissions],
    );

    if (permission.rowCount !== permissions.length) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid permission." });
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
           (organization_id, branch_id, name, email, phone, password_hash, role, designation, slug)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id, organization_id, branch_id, name, email, phone, role, designation`,
      [
        organization_id,
        branch_id || null,
        name,
        email_address,
        phone || null,
        hashed_password,
        role,
        designation || null,
        slug,
      ],
    );
    const user = result.rows[0];

    for (const permission of permissions) {
      await db.query(
        `INSERT INTO user_permissions (user_id, permission_id) VALUES ($1, $2) RETURNING *`,
        [user.id, permission],
      );
    }

    await db.query("COMMIT");
    try {
      await sent_welcome_email(user, organization.rows[0]);
    } catch {
      console.error("Welcome email delivery failed.");
    }

    return res.status(201).json({
      success: true,
      message: "User created successfully. Please verify your email.",
      data: user,
    });
  } catch (error) {
    if (db) await db.query("ROLLBACK");
    return res
      .status(500)
      .json({ success: false, message: "Internal server error." });
  } finally {
    if (db) db.release();
  }
};

export const list_users = async (req, res) => {
  try {
    const { organization_id } = req.user;

    const users = await pool.query(
      `SELECT id, name, email, status, designation, last_login_at, branch_id
       FROM users
       WHERE organization_id = $1`,
      [organization_id],
    );

    return res.status(200).json({
      success: true,
      data: users.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal server error." });
  }
};

export const update_employee_status = async (req, res) => {
  const { status } = req.body;
  const user_id = req.params.id;
  const { organization_id } = req.user;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        user_id,
      )
    ) {
      return res.status(400).json({ success: false, message: "Invalid ID." });
    }
    if (!["active", "inactive", "suspended"].includes(status)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid employee status." });
    }
    const { rows } = await pool.query(
      `UPDATE users 
      SET status = $1, updated_at = NOW() 
      WHERE id = $2 AND organization_id = $3 AND status != $4 RETURNING id, name, email, branch_id, status`,
      [status, user_id, organization_id, status],
    );
    if (!rows.length) {
      return res
        .status(404)
        .json({ success: false, message: "Editable employee not found." });
    }

    return res.status(200).json({
      success: true,
      message: "employee status updated successfully.",
      data: rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};
