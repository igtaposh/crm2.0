import assert from "node:assert/strict";
import test from "node:test";
import {
  mirror_email,
  run_whatsapp_worker_once,
} from "../utils/whatsapp_worker.js";

function fake_db(message) {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("WITH next_message")) return { rows: [message] };
      return { rows: [] };
    },
    release() {},
  };
  return {
    calls,
    async connect() {
      return client;
    },
    async query(sql, params = []) {
      calls.push({ sql, params });
      return { rows: [] };
    },
  };
}

test("WhatsApp acknowledgement uses query_received template variables in order", async () => {
  const original_template = process.env.LEMINAI_TEMPLATE_QUARY_ACKNOWLEDGEMENT;
  process.env.LEMINAI_TEMPLATE_QUARY_ACKNOWLEDGEMENT = "query_received";
  const snapshot = {
    client: { name: "Guest", phone: "9876543210" },
    organization: { id: "organization-id", name: "Example Travel" },
    branch: { id: "branch-id", branch_name: null },
    representative: null,
    quary: {
      id: "query-id",
      quary_no: "Q-01",
      itinerary_name: "Europe Tour",
      date_from: "2027-01-02",
      date_to: "2027-01-08",
      adults: 2,
      childs: 1,
      destinations: [],
    },
  };
  const job = {
    id: "email-job-id",
    email_type: "quary_acknowledgement",
    payload: { snapshot },
  };
  const calls = [];
  const db = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("RETURNING *")) return { rows: [job] };
      return { rows: [] };
    },
  };

  try {
    assert.equal(await mirror_email(db), true);
  } finally {
    if (original_template === undefined) {
      delete process.env.LEMINAI_TEMPLATE_QUARY_ACKNOWLEDGEMENT;
    } else {
      process.env.LEMINAI_TEMPLATE_QUARY_ACKNOWLEDGEMENT = original_template;
    }
  }

  const insert = calls.find((call) =>
    call.sql.includes("INSERT INTO whatsapp_messages"),
  );
  assert.ok(insert, "acknowledgement should be queued for the WhatsApp worker");
  assert.deepEqual(JSON.parse(insert.params[9]), [
    "Q-01",
    "Guest",
    "Europe Tour",
    "2 Jan 2027",
    "8 Jan 2027",
    "2",
    "1",
  ]);
  assert.equal(insert.params[10], "query_received");
});

test("WhatsApp worker marks a delivered supplier request as sent", async () => {
  const message = {
    id: "message-id",
    booking_id: "booking-id",
    notification_type: "hotel_request",
    attempts: 1,
    max_attempts: 5,
  };
  const db = fake_db(message);
  const sent = await run_whatsapp_worker_once({
    db,
    whatsapp_sender: async () => ({ status: "sent", id: "provider-id" }),
  });

  assert.equal(sent, true);
  assert.ok(
    db.calls.some(
      (call) =>
        call.sql.includes("UPDATE whatsapp_messages") &&
        call.params[0] === "sent",
    ),
  );
  const message_update = db.calls.find((call) => call.params[0] === "sent");
  assert.match(message_update.sql, /failure_reason = \$4::text/);
  assert.match(message_update.sql, /'reason', \$4::text/);
  assert.ok(db.calls.some((call) => call.sql.includes("UPDATE bookings")));
});

test("WhatsApp worker schedules a failed delivery for retry", async () => {
  const message = {
    id: "message-id",
    notification_type: "quary_acknowledgement",
    attempts: 1,
    max_attempts: 5,
  };
  const db = fake_db(message);
  const original_error = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args);
  try {
    await run_whatsapp_worker_once({
      db,
      whatsapp_sender: async () => ({
        status: "failed",
        reason: "provider down",
      }),
    });
  } finally {
    console.error = original_error;
  }

  const update = db.calls.find(
    (call) => call.sql.includes("UPDATE whatsapp_messages") && call.params[0] === "generated",
  );
  assert.ok(update);
  assert.equal(update.params[3], "provider down");
  assert.deepEqual(logs[0], [
    "WhatsApp message message-id (quary_acknowledgement) failed:",
    "provider down",
  ]);
});

test("WhatsApp worker does not retry a permanent provider rejection", async () => {
  const message = {
    id: "message-id",
    notification_type: "service_message",
    attempts: 1,
    max_attempts: 5,
  };
  const db = fake_db(message);
  await run_whatsapp_worker_once({
    db,
    whatsapp_sender: async () => ({
      status: "failed",
      retryable: false,
      reason: "Outside the 24-hour window.",
    }),
  });

  const update = db.calls.find(
    (call) =>
      call.sql.includes("UPDATE whatsapp_messages") &&
      call.params[0] === "failed",
  );
  assert.ok(update);
  assert.equal(update.params[3], "Outside the 24-hour window.");
});
