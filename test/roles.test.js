import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import pool from "../config/db.js";
import jwt from "jsonwebtoken";
import { queryOptions, itineraryOptions } from "../controllers/form_options.js";
import { list_user_profile } from "../controllers/users/user.js";
import { authenticate, check_permission } from "../middlewares/auth.js";
import {
  saveRole,
  deleteRole,
  canAssign,
  changeRole,
} from "../controllers/users/roles.js";

// Use one connection so every change, including the migration, rolls back.
test("role migration and role access", async () => {
  const db = await pool.connect();
  const connect = pool.connect;
  const query = pool.query;
  try {
    await db.query("BEGIN");
    const schema = await readFile(
      "database/migrations/003_users_schema.sql",
      "utf8",
    );
    const migration = await readFile(
      "database/migrations/017_user_roles.sql",
      "utf8",
    );
    await db.query(schema);
    await db.query(migration);
    await db.query(migration);
    const roles =
      await db.query(`SELECT r.id, lower(r.name) AS name, array_agg(p.module || '.' || p.action) AS grants
      FROM user_roles r JOIN role_permissions rp ON r.id = rp.role_id
      JOIN permissions p ON p.id = rp.permission_id WHERE r.organization_id IS NULL GROUP BY r.id`);
    const grants = Object.fromEntries(
      roles.rows.map((r) => [r.name, r.grants]),
    );
    assert.equal(grants.admin.length, 16);
    assert.equal(grants.sales.length, 13);
    assert.ok(grants.sales.includes("payments.read"));
    assert.ok(!grants.sales.includes("payments.create"));
    assert.equal(grants.service.length, 32);
    assert.ok(!grants.service.includes("quaries.create"));
    assert.deepEqual(grants.accounts.sort(), [
      "invoices.read",
      "payments.read",
    ]);
    const user = (
      await db.query("SELECT id,organization_id,role_id FROM users LIMIT 1")
    ).rows[0];
    if (!user) return;
    user.shared_role = true;
    user.role = "Admin";
    const permission = (await db.query("SELECT id FROM permissions LIMIT 1"))
      .rows[0].id;
    const req = {
      user,
      params: {},
      body: { name: "Test " + crypto.randomUUID(), permissions: [permission] },
    };
    const res = {
      status(code) {
        this.code = code;
        return this;
      },
      json(body) {
        this.body = body;
      },
    };
    pool.query = db.query.bind(db);
    pool.connect = async () => ({
      query(sql, args) {
        if (sql === "BEGIN") return db.query("SAVEPOINT role_test");
        if (sql === "COMMIT") return db.query("RELEASE SAVEPOINT role_test");
        if (sql === "ROLLBACK")
          return db.query("ROLLBACK TO SAVEPOINT role_test");
        return db.query(sql, args);
      },
      release() {},
    });
    // Exercise the session and the form lookups without a real login or email.
    const originalSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = crypto.randomUUID();
    try {
      const sales = roles.rows.find((role) => role.name === "sales");
      await db.query(
        "UPDATE users SET role_id=$1,email_verified=true,status='active',session_version=1 WHERE id=$2",
        [sales.id, user.id],
      );
      const token = jwt.sign(
        { type: "organization_user", id: user.id, version: 1 },
        process.env.JWT_SECRET,
      );
      const session = {
        baseUrl: "/api/user",
        headers: { authorization: "Bearer " + token },
      };
      await authenticate(session, res, (error) => {
        if (error) throw error;
      });
      assert.equal(session.user.role, "Sales");
      await list_user_profile(session, res);
      assert.equal(res.body.data.permissions.length, 13);
      await queryOptions(session, res);
      assert.ok(Array.isArray(res.body.data.client));
      await itineraryOptions(session, res);
      assert.ok(Array.isArray(res.body.data.hotel_ids));
    } finally {
      process.env.JWT_SECRET = originalSecret;
    }
    await saveRole(req, res);
    assert.equal(res.code, 201);
    req.params.id = res.body.data.id;
    assert.ok(await canAssign(user, req.params.id));
    assert.ok(
      !(await canAssign(
        { ...user, organization_id: crypto.randomUUID() },
        req.params.id,
      )),
    );
    req.body.name += " edited";
    await saveRole(req, res);
    assert.equal(res.code, 200);
    req.body.permissions = [crypto.randomUUID()];
    await saveRole(req, res);
    assert.equal(res.code, 400);
    await changeRole(
      { ...req, params: { id: user.id }, body: { role_id: req.params.id } },
      res,
    );
    assert.equal(res.code, 403);
    await deleteRole(req, res);
    assert.equal(res.body.success, true);
    req.params.id = roles.rows[0].id;
    await deleteRole(req, res);
    assert.equal(res.code, 404);
  } finally {
    pool.connect = connect;
    pool.query = query;
    await db.query("ROLLBACK");
    db.release();
    await pool.end();
  }
});
test("access checks apply to the signed-in user", () => {
  const user = { permissions: [{ module: "payments", action: "read" }] };
  const response = {
    status(code) {
      this.code = code;
      return this;
    },
    json() {},
  };
  let allowed = false;
  check_permission("payments", "read")({ user }, response, () => {
    allowed = true;
  });
  assert.equal(allowed, true);
  check_permission("payments", "create")({ user }, response, () =>
    assert.fail(),
  );
  assert.equal(response.code, 403);
});
