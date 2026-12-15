import { randomInt } from "node:crypto";
import { send_otp_email } from "../../utils/send_otp_email.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import pool from "../../config/db.js";

export const super_admin_login = async (req, res) => {
  const { password, email } = req.body;

  try {
    if (
      !email ||
      email.length > 250 ||
      typeof email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== "string" ||
      !password ||
      Buffer.byteLength(password) > 72
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid email and password.",
      });
    }

    const result = await pool.query(
      "SELECT id, email, session_version, password_hash FROM super_admins WHERE email = $1 LIMIT 1",
      [email.toLowerCase()],
    );

    if (result.rowCount === 0) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const admin = result.rows[0];
    const password_is_valid = await bcrypt.compare(
      password,
      admin.password_hash,
    );

    if (!password_is_valid) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const token = jwt.sign(
      { id: admin.id, type: "super_admin", version: admin.session_version },
      process.env.JWT_SECRET,
      { expiresIn: "1d" },
    );

    res.cookie("super_admin_token", token, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: "/",
      maxAge: 24 * 60 * 60 * 1000,
    });

    await pool.query(
      "UPDATE super_admins SET last_login_at = NOW() WHERE id = $1",
      [admin.id],
    );

    return res.status(200).json({
      success: true,
      message: "Super admin login successful.",
      admin: {
        id: admin.id,
        email: admin.email,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  }
};

export const super_admin_logout = async (req, res) => {
  try {
    await pool.query(
      "UPDATE super_admins SET session_version = session_version + 1 WHERE id = $1",
      [req.user.id],
    );
    res.clearCookie("super_admin_token", {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: "/",
    });
    return res.status(200).json({
      success: true,
      message: "Super admin logout successful.",
    });
  } catch {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_super_admin_profile = async (req, res) => {
  const id = req.user.id;
  const { email, password } = req.body;

  if (
    typeof password !== "string" ||
    !password ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    return res.status(400).json({
      success: false,
      message: "A valid current password is required.",
    });
  }

  const new_email =
    typeof email === "string" ? email.trim().toLowerCase() : null;

  if (
    email == null ||
    !new_email ||
    new_email.length > 250 ||
    !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(new_email)
  ) {
    return res.status(400).json({
      success: false,
      message: "Please enter a valid email.",
    });
  }

  try {
    const result = await pool.query(
      `SELECT * FROM super_admins WHERE id = $1`,
      [id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Super admin not found.",
      });
    }

    const { password_hash } = result.rows[0];

    if (!(await bcrypt.compare(password, password_hash))) {
      return res.status(403).json({
        success: false,
        message: "Current password is incorrect.",
      });
    }

    const updated_admin = await pool.query(
      `UPDATE super_admins SET email = $1, updated_at = NOW() WHERE id = $2 AND password_hash = $3 RETURNING id`,
      [new_email, id, password_hash],
    );

    if (updated_admin.rowCount === 0) {
      return res.status(409).json({
        success: false,
        message: "Admin account changed or email is already in use.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Admin profile updated successfully.",
      admin: updated_admin.rows[0],
    });
  } catch (error) {
    if (error.code === "23505") {
      return res
        .status(409)
        .json({ success: false, message: "Email is already in use." });
    }
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const update_super_admin_password = async (req, res) => {
  const id = req.user.id;
  const { old_password, new_password } = req.body || {};

  try {
    if (
      typeof old_password !== "string" ||
      !old_password ||
      typeof new_password !== "string" ||
      !new_password
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Old password and new password are required and must be strings.",
      });
    }

    if (Buffer.byteLength(old_password, "utf8") > 72) {
      return res.status(400).json({
        success: false,
        message: "Invalid old password.",
      });
    }

    if (
      !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,64}$/.test(
        new_password,
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Password must contain 8-64 characters, including uppercase, lowercase, number and special character.",
      });
    }

    const result = await pool.query(
      `SELECT password_hash FROM super_admins WHERE id = $1`,
      [id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Super admin not found.",
      });
    }

    const { password_hash } = result.rows[0];

    if (!(await bcrypt.compare(old_password, password_hash))) {
      return res.status(403).json({
        success: false,
        message: "Old password is incorrect.",
      });
    }

    if (await bcrypt.compare(new_password, password_hash)) {
      return res.status(400).json({
        success: false,
        message: "New password must be different from the old password.",
      });
    }

    const salt_rounds = Number(process.env.SALT_ROUNDS);

    if (!Number.isInteger(salt_rounds) || salt_rounds < 4 || salt_rounds > 31) {
      return res.status(500).json({
        success: false,
        message: "Internal server error.",
      });
    }

    const hashed_password = await bcrypt.hash(new_password, salt_rounds);
    const updated_admin = await pool.query(
      `UPDATE super_admins SET password_hash = $1, session_version = session_version + 1, updated_at = NOW() WHERE id = $2 AND password_hash = $3`,
      [hashed_password, id, password_hash],
    );

    if (updated_admin.rowCount === 0) {
      return res.status(409).json({
        success: false,
        message: "Admin account changed during the request. Please try again.",
      });
    }

    res.clearCookie("super_admin_token", {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: "/",
    });

    return res.status(200).json({
      success: true,
      message: "Admin password updated successfully. Please log in again.",
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const sent_super_admin_password_reset_otp = async (req, res) => {
  const { email } = req.body;

  try {
    if (
      typeof email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid email address.",
      });
    }

    const { rows } = await pool.query(
      `SELECT id, email, session_version FROM super_admins WHERE LOWER(email) = $1 LIMIT 1`,
      [email.trim().toLowerCase()],
    );

    const account = rows[0];

    if (account) {
      const salt_rounds = Number(process.env.SALT_ROUNDS);
      const otp = randomInt(100000, 1000000).toString();
      const otp_hash = await bcrypt.hash(otp, salt_rounds);

      await pool.query(
        `INSERT INTO admin_otps (email, otp_hash, expires_at) VALUES ($1, $2, NOW() + INTERVAL '10 minutes') ON CONFLICT (email) DO UPDATE SET otp_hash = EXCLUDED.otp_hash, expires_at = EXCLUDED.expires_at`,
        [account.email, otp_hash],
      );

      await send_otp_email({
        email: account.email,
        otp,
        subject: "Password reset OTP",
        heading: "Reset your password",
        expires_in_minutes: 10,
      });
    }

    return res.status(200).json({
      success: true,
      message: "If the account exists, an OTP will be sent.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to process password reset.",
    });
  }
};

export const verify_super_admin_password_reset_otp = async (req, res) => {
  const { email, otp } = req.body;
  try {
    if (
      typeof email !== "string" ||
      typeof otp !== "string" ||
      !/^\d{6}$/.test(otp)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid email or OTP.",
      });
    }

    const { rows } = await pool.query(
      `SELECT id, email, session_version FROM super_admins WHERE LOWER(email) = $1 LIMIT 1`,
      [email.trim().toLowerCase()],
    );

    const account = rows[0];

    if (!account) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired OTP.",
      });
    }

    const valid_otp = await pool.query(
      `SELECT otp_hash FROM admin_otps WHERE email = $1 AND expires_at > NOW()`,
      [email.trim().toLowerCase()],
    );

    if (valid_otp.rowCount == 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired OTP.",
      });
    }

    if (!(await bcrypt.compare(otp, valid_otp.rows[0].otp_hash))) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired OTP.",
      });
    }

    const consumed = await pool.query(
      "DELETE FROM admin_otps WHERE email = $1 AND otp_hash = $2 AND expires_at > NOW()",
      [account.email, valid_otp.rows[0].otp_hash],
    );
    if (!consumed.rowCount) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid or expired OTP." });
    }
    const reset_token = jwt.sign(
      {
        email: account.email,
        version: account.session_version,
        purpose: "password_reset",
      },
      process.env.JWT_SECRET,
      { expiresIn: "10m" },
    );

    return res.status(200).json({
      success: true,
      message: "OTP verified successfully.",
      reset_token,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const reset_super_admin_password = async (req, res) => {
  const { reset_token, password } = req.body;

  try {
    if (
      typeof reset_token !== "string" ||
      typeof password !== "string" ||
      !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,64}$/.test(
        password,
      )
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

    if (decoded.purpose !== "password_reset" || !decoded.email) {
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
      `UPDATE "super_admins"
       SET password_hash = $1, session_version = session_version + 1, updated_at = NOW() WHERE email = $2 AND session_version = $3`,
      [password_hash, decoded.email, decoded.version],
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
