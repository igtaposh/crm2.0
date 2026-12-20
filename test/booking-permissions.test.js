import assert from "node:assert/strict";
import test from "node:test";
import { create_booking } from "../controllers/quaries/bookings.js";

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
