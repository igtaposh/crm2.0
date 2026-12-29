import assert from "node:assert/strict";
import test from "node:test";
import pool from "../config/db.js";
import { create_hotel_vendor } from "../controllers/masters/hotel_vendor.js";

test("hotel vendors can be created without destination assignments", async () => {
  const queries = [];
  const vendor = { id: "vendor-id", name: "Valley Stays" };
  const originalQuery = pool.query;
  const originalConnect = pool.connect;
  const db = {
    async query(sql) {
      queries.push(sql);
      if (sql.includes("INSERT INTO hotel_vendors"))
        return { rows: [vendor] };
      return { rows: [] };
    },
    release() {},
  };
  pool.query = async (sql) => {
    queries.push(sql);
    return { rowCount: 0, rows: [] };
  };
  pool.connect = async () => db;

  let status;
  let response;
  const res = {
    status(code) {
      status = code;
      return this;
    },
    json(body) {
      response = body;
      return body;
    },
  };

  try {
    await create_hotel_vendor(
      {
        user: {
          id: "user-id",
          organization_id: "organization-id",
          branch_id: null,
        },
        body: {
          name: "Valley Stays",
          phone: "9000000001",
        },
      },
      res,
    );
  } finally {
    pool.query = originalQuery;
    pool.connect = originalConnect;
  }

  assert.equal(status, 201);
  assert.deepEqual(response.data, vendor);
  assert.equal(
    queries.some((sql) => sql.includes("hotel_vendor_destinations")),
    false,
  );
});
