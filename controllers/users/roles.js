import pool from "../../config/db.js";

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const defaults = ["admin", "sales", "service", "accounts"];

export function isAdmin(user) {
  return user.shared_role && user.role.toLowerCase() === "admin";
}

// Employees can select roles in their own organization or a shared template.
export async function canAssign(user, roleId) {
  if (typeof roleId !== "string" || !uuid.test(roleId)) return false;
  const result = await pool.query(
    `SELECT id FROM user_roles WHERE id = $1
     AND (organization_id = $2 OR organization_id IS NULL)
     AND ($3 OR lower(name) <> 'admin')`,
    [roleId, user.organization_id, isAdmin(user)],
  );
  return result.rowCount === 1;
}

export async function listRoles(req, res) {
  const { rows } = await pool.query(
    `SELECT r.id, r.name, r.organization_id IS NULL AS shared,
       ARRAY(SELECT permission_id FROM role_permissions WHERE role_id = r.id) AS permissions
     FROM user_roles r
     WHERE r.organization_id IS NULL OR r.organization_id = $1
     ORDER BY shared DESC, lower(r.name)`,
    [req.user.organization_id],
  );
  res.json({ success: true, data: rows });
}

export async function roleOptions(req, res) {
  const { rows } = await pool.query(
    `SELECT id, name FROM user_roles
     WHERE (organization_id IS NULL OR organization_id = $1)
       AND ($2 OR lower(name) <> 'admin') ORDER BY lower(name)`,
    [req.user.organization_id, isAdmin(req.user)],
  );
  res.json({ success: true, data: rows });
}

export async function listPermissions(req, res) {
  const { rows } = await pool.query(
    "SELECT id, module, action FROM permissions ORDER BY module, action",
  );
  res.json({ success: true, data: rows });
}

export async function saveRole(req, res) {
  const { id } = req.params;
  const { name, permissions } = req.body || {};
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.trim().length > 100 ||
    defaults.includes(name.trim().toLowerCase()) ||
    (id && !uuid.test(id))
  ) {
    return res
      .status(400)
      .json({ message: "Choose a valid, non-reserved role name." });
  }
  if (
    !Array.isArray(permissions) ||
    !permissions.length ||
    !permissions.every((value) => typeof value === "string" && uuid.test(value))
  ) {
    return res
      .status(400)
      .json({ message: "Select at least one valid permission." });
  }
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const valid = await db.query(
      "SELECT id FROM permissions WHERE id = ANY($1::uuid[])",
      [permissions],
    );
    if (valid.rowCount !== permissions.length) {
      await db.query("ROLLBACK");
      return res
        .status(400)
        .json({ message: "Unknown or duplicate permission." });
    }
    let role;
    if (id) {
      const result = await db.query(
        `UPDATE user_roles SET name = $1 WHERE organization_id = $2 AND id = $3
         AND id <> $4 RETURNING id, name`,
        [name.trim(), req.user.organization_id, id, req.user.role_id],
      );
      if (!result.rowCount) {
        await db.query("ROLLBACK");
        return res.status(403).json({ message: "You cannot edit this role." });
      }
      role = result.rows[0];
      await db.query("DELETE FROM role_permissions WHERE role_id = $1", [id]);
    } else {
      const result = await db.query(
        "INSERT INTO user_roles(name, organization_id) VALUES ($1,$2) RETURNING id, name",
        [name.trim(), req.user.organization_id],
      );
      role = result.rows[0];
    }
    await db.query(
      "INSERT INTO role_permissions(role_id, permission_id) SELECT $1, unnest($2::uuid[])",
      [role.id, permissions],
    );
    await db.query("COMMIT");
    res.status(id ? 200 : 201).json({ success: true, data: role });
  } catch (error) {
    await db.query("ROLLBACK");
    if (error.code === "23505")
      return res.status(409).json({ message: "Role name already exists." });
    throw error;
  } finally {
    db.release();
  }
}

export async function deleteRole(req, res) {
  if (!uuid.test(req.params.id))
    return res.status(400).json({ message: "Invalid role." });
  try {
    const result = await pool.query(
      "DELETE FROM user_roles WHERE id = $1 AND organization_id = $2",
      [req.params.id, req.user.organization_id],
    );
    if (!result.rowCount)
      return res.status(404).json({ message: "Custom role not found." });
    res.json({ success: true });
  } catch (error) {
    if (error.code === "23503")
      return res
        .status(409)
        .json({ message: "Reassign users before deleting this role." });
    throw error;
  }
}

export async function changeRole(req, res) {
  const { role_id } = req.body || {};
  if (!uuid.test(req.params.id) || !(await canAssign(req.user, role_id))) {
    return res.status(400).json({ message: "Invalid user or role." });
  }
  const result = await pool.query(
    `UPDATE users SET role_id = $1, updated_at = now()
     WHERE id = $2 AND organization_id = $3 AND id <> $4
     AND ($6::uuid IS NULL OR branch_id = $6)
     AND ($5 OR role_id NOT IN (SELECT id FROM user_roles WHERE lower(name) = 'admin'))
     RETURNING id`,
    [
      role_id,
      req.params.id,
      req.user.organization_id,
      req.user.id,
      isAdmin(req.user),
      req.user.branch_id,
    ],
  );
  if (!result.rowCount)
    return res
      .status(403)
      .json({ message: "You cannot change this user's role." });
  res.json({ success: true });
}
