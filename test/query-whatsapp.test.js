import assert from "node:assert/strict";
import test from "node:test";
import pool from "../config/db.js";
import { create_quary } from "../controllers/quaries/quary.js";

test("creating a query queues its WhatsApp acknowledgement even without email", async () => {
  const ids = {
    organization: "11111111-1111-4111-8111-111111111111",
    client: "22222222-2222-4222-8222-222222222222",
    destination: "33333333-3333-4333-8333-333333333333",
    user: "44444444-4444-4444-8444-444444444444",
    quary: "55555555-5555-4555-8555-555555555555",
  };
  const tomorrow = new Date(Date.now() + 2 * 86400000)
    .toISOString()
    .slice(0, 10);
  const date_to = new Date(Date.now() + 6 * 86400000)
    .toISOString()
    .slice(0, 10);
  const statements = [];
  const db = {
    async query(sql, params = []) {
      statements.push({ sql, params });
      if (sql.includes("SELECT $1::date")) {
        return { rows: [{ is_valid: true }] };
      }
      if (sql.includes("FROM active_clients")) {
        return { rowCount: 1, rows: [{ id: ids.client }] };
      }
      if (sql.includes("FROM active_destinations")) {
        return { rowCount: 1, rows: [{ id: ids.destination }] };
      }
      if (sql.includes("INSERT INTO quaries")) {
        return { rows: [{ id: ids.quary }] };
      }
      if (sql.includes("FROM quaries q")) {
        return {
          rowCount: 1,
          rows: [{
            id: ids.quary,
            organization_id: ids.organization,
            branch_id: null,
            client: ids.client,
            client_name: "Guest",
            client_email: null,
            client_phone: "9876543210",
            organization_name: "Example Travel",
            branch_name: null,
            quary_no: "Q-01",
            travel_month: "January",
            date_from: tomorrow,
            date_to,
            adults: 2,
            childs: 0,
            status: "draft",
            created_at: new Date(),
            currency: "inr",
          }],
        };
      }
      if (sql.includes("FROM quary_destinations qd")) {
        return {
          rows: [{ id: ids.destination, title: "Goa" }],
        };
      }
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const original_connect = pool.connect;
  const original_query = pool.query;
  pool.connect = async () => db;
  pool.query = async (sql) => {
    statements.push({ sql, params: [] });
    return { rows: [] };
  };

  let status;
  let response_body;
  const res = {
    status(code) {
      status = code;
      return this;
    },
    json(body) {
      response_body = body;
      return body;
    },
  };

  try {
    await create_quary(
      {
        user: {
          id: ids.user,
          organization_id: ids.organization,
          branch_id: null,
        },
        body: {
          client: ids.client,
          travel_month: "January",
          date_from: tomorrow,
          date_to,
          adults: 2,
          childs: 0,
          destination_ids: [ids.destination],
        },
      },
      res,
    );
  } finally {
    pool.connect = original_connect;
    pool.query = original_query;
  }

  assert.equal(status, 201);
  assert.equal(response_body.data.id, ids.quary);
  const acknowledgement = statements.find((statement) =>
    statement.sql.includes("INSERT INTO email_jobs"),
  );
  assert.ok(acknowledgement, "query creation should queue an acknowledgement");
  assert.equal(acknowledgement.params[1], ids.quary);
  assert.equal(
    acknowledgement.params[3],
    "quary_acknowledgement",
  );
  assert.equal(
    acknowledgement.params[4],
    `quary:${ids.quary}:acknowledgement`,
  );
  assert.equal(acknowledgement.params[5], null);
  const payload = JSON.parse(acknowledgement.params[6]);
  assert.equal(payload.snapshot.client.phone, "9876543210");
});
