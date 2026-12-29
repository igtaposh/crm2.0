import assert from "node:assert/strict";
import test from "node:test";
import { create_booking } from "../controllers/quaries/bookings.js";
import pool from "../config/db.js";

// Missing dates stop the request at validation (400), before any database write.
for (const [module, action, hotel, transport] of [
  ["hotels", "read", 400, 403],
  ["hotels", "create", 400, 403],
  ["hotels", "update", 400, 403],
  ["transports", "read", 403, 400],
  ["transports", "create", 403, 400],
  ["transports", "update", 403, 400],
  ["bookings", "create", 403, 403],
  ["quaries", "read", 403, 403],
]) {
  test(`${module} ${action} grants only the expected booking access`, async () => {
    const user = { permissions: [{ module, action }] };
    const res = { status: (code) => ({ json: () => code }) };
    for (const [kind, expected] of Object.entries({ hotel, transport })) {
      const result = await create_booking({ user, body: { kind } }, res);
      assert.equal(result, expected, kind);
    }
  });
}

test("transport bookings require pickup and drop locations", async () => {
  const user = { permissions: [{ module: "transports", action: "create" }] };
  const response = { status: (code) => ({ json: () => code }) };
  const body = {
    kind: "transport",
    request_id: "11111111-1111-4111-8111-111111111111",
    resource_id: "22222222-2222-4222-8222-222222222222",
    start_date: "2027-01-01",
    seat_type: "Standard",
    requirements: "Two seats",
  };

  for (const missingLocation of ["pickup_location", "drop_location"]) {
    assert.equal(
      await create_booking({ user, body }, response),
      400,
      missingLocation,
    );
    body[missingLocation] = "Station";
  }
});

test("completed-query transport booking queues its supplier request", async () => {
  const query_id = "11111111-1111-4111-8111-111111111111";
  const organization_id = "22222222-2222-4222-8222-222222222222";
  const branch_id = "33333333-3333-4333-8333-333333333333";
  const resource_id = "44444444-4444-4444-8444-444444444444";
  const itinerary_id = "55555555-5555-4555-8555-555555555555";
  const client_id = "66666666-6666-4666-8666-666666666666";
  const statements = [];
  const db = {
    async query(sql, params) {
      statements.push({ sql, params });
      if (sql.includes("FROM quaries")) {
        return {
          rows: [{
            quary_id: query_id,
            adults: 2,
            childs: 0,
            transport: null,
            organization_id,
            branch_id,
            quary_no: "Q-01",
            status: "completed",
            deleted_at: null,
            client: client_id,
            itinerary_id,
            date_from: "2099-01-01",
            date_to: "2099-01-05",
            today: "2098-12-31",
          }],
        };
      }
      if (sql.includes("FROM clients")) {
        return { rows: [{ name: "Guest", deleted_at: null }] };
      }
      if (sql.includes("FROM active_itineraries")) {
        return { rows: [{ id: itinerary_id }] };
      }
      if (
        sql.includes("FROM quary_destinations") ||
        sql.includes("FROM active_hotels")
      ) {
        return { rows: [] };
      }
      if (sql.includes("FROM active_transports")) {
        return {
          rows: [{
            id: resource_id,
            name: "Van",
            vehicle_type: "Van",
            vehicle_number: "AB1234",
            phone: "9876543210",
            operator: "Operator",
            operator_phone: "9876543211",
          }],
        };
      }
      if (sql.includes("INSERT INTO bookings")) {
        return { rows: [{ id: "booking" }] };
      }
      return { rows: [] };
    },
    release() {},
  };
  const originalConnect = pool.connect;
  pool.connect = async () => db;
  let status;
  let responseBody;
  const res = {
    status(code) {
      status = code;
      return this;
    },
    json(body) {
      responseBody = body;
      return body;
    },
  };

  try {
    await create_booking(
      {
        params: { id: query_id },
        user: {
          id: "77777777-7777-4777-8777-777777777777",
          organization_id,
          branch_id,
          permissions: [{ module: "transports", action: "create" }],
        },
        body: {
          kind: "transport",
          request_id: "88888888-8888-4888-8888-888888888888",
          resource_id,
          start_date: "2099-01-02",
          seat_type: "Standard",
          requirements: "Two seats",
          pickup_location: "Station",
          drop_location: "Airport",
        },
      },
      res,
    );
  } finally {
    pool.connect = originalConnect;
  }

  assert.equal(status, 201);
  assert.equal(responseBody.id, "booking");
  const queuedMessage = statements.find((statement) =>
    statement.sql.includes("INSERT INTO whatsapp_messages"),
  );
  assert.ok(queuedMessage, "supplier request should be queued");
  const bookingInsert = statements.find((statement) =>
    statement.sql.includes("INSERT INTO bookings"),
  );
  assert.equal(bookingInsert.params[8].pickup_location, "Station");
  assert.equal(bookingInsert.params[8].drop_location, "Airport");
});
