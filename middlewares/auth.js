import jwt from "jsonwebtoken";
import pool from "../config/db.js";

export const authenticate = async (req, res, next) => {
  try {
    const cookie = req.baseUrl.startsWith("/api/admin")
      ? req.cookies?.super_admin_token
      : req.cookies?.user_token;
    const token = req.headers.authorization
      ? req.headers.authorization.match(/^Bearer (\S+)$/i)?.[1]
      : cookie;

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });

    // Super admin authentication
    if (decoded.type === "super_admin") {
      if (!req.baseUrl.startsWith("/api/admin")) {
        return res
          .status(403)
          .json({ success: false, message: "Organization user required." });
      }
      const { rows } = await pool.query(
        "SELECT id, email FROM super_admins WHERE id = $1 AND session_version = $2",
        [decoded.id, decoded.version],
      );
      if (!rows.length) {
        return res
          .status(401)
          .json({ success: false, message: "Invalid session." });
      }
      req.user = {
        ...rows[0],
        type: "super_admin",
      };

      return next();
    }

    // Organization user authentication
    if (decoded.type === "organization_user") {
      const { rows } = await pool.query(
        `SELECT u.id, u.name, u.email, u.organization_id, u.branch_id, u.status
         FROM users u
         JOIN organizations o ON o.id = u.organization_id
         LEFT JOIN branches b ON b.id = u.branch_id AND b.organization_id = u.organization_id
         WHERE u.id = $1 AND u.session_version = $2 AND u.email_verified
         AND u.status = 'active' AND o.status = 'active' AND (u.branch_id IS NULL OR b.status = 'active')`,
        [decoded.id, decoded.version],
      );

      if (rows.length === 0) {
        return res.status(401).json({
          success: false,
          message: "Invalid or inactive account.",
        });
      }

      req.user = {
        ...rows[0],
        type: "organization_user",
      };

      return next();
    }

    return res.status(401).json({
      success: false,
      message: "Invalid user type.",
    });
  } catch (error) {
    if (
      error.name === "JsonWebTokenError" ||
      error.name === "TokenExpiredError" ||
      error.name === "NotBeforeError"
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired token.",
      });
    }

    return next(error);
  }
};

export const super_admin_only = (req, res, next) => {
  if (req.user?.type !== "super_admin") {
    return res.status(403).json({
      success: false,
      message: "Super admin access required.",
    });
  }

  return next();
};

export const check_permission = (module, action) => {
  return async (req, res, next) => {
    if (req.user?.type !== "organization_user") {
      return res.status(403).json({
        success: false,
        message: "Organization user access required.",
      });
    }

    try {
      const { rows } = await pool.query(
        `SELECT p.id, p.module, p.action
         FROM user_permissions up JOIN permissions p ON p.id = up.permission_id
         WHERE up.user_id = $1 AND p.module = $2 AND p.action = $3
         AND p.organization_id = $4 LIMIT 1`,
        [req.user.id, module, action, req.user.organization_id],
      );
      if (rows.length === 0) {
        return res.status(403).json({
          success: false,
          message: "Permission denied.",
        });
      }

      return next();
    } catch (error) {
      return next(error);
    }
  };
};
