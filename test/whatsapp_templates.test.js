import assert from "node:assert/strict";
import test from "node:test";
import {
  WHATSAPP_TEMPLATES,
  list_template_configs,
  resolve_template_config,
} from "../utils/whatsapp_templates.js";
import { build_template_payload } from "../utils/whatsapp_data.js";
import { queue_due_trip_reminders } from "../utils/whatsapp_worker.js";
import { create_booking } from "../controllers/quaries/bookings.js";
import pool from "../config/db.js";

test("all 10 approved WhatsApp templates have <= 10 variables and valid config", () => {
  const required_keys = [
    "hotel_booking",
    "transport_booking",
    "query_confirmed",
    "trip_confirmation",
    "payment_receipt",
    "trip_cancellation",
    "refund_confirmation",
    "trip_reminder",
    "hotel_accommodation_details",
    "transport_details",
  ];

  for (const key of required_keys) {
    const config = WHATSAPP_TEMPLATES[key];
    assert.ok(config, `Missing config for ${key}`);
    assert.ok(
      config.variables.length >= 1 && config.variables.length <= 10,
      `${key} must have 1-10 variables`,
    );
  }

  const catalog = list_template_configs();
  assert.ok(catalog.length >= 11);
});

test("resolve_template_config reports missing template name and language clearly", () => {
  const prev_name = process.env.LEMINAI_TEMPLATE_TRIP_REMINDER;
  const prev_lang = process.env.LEMINAI_TEMPLATE_LANGUAGE;
  delete process.env.LEMINAI_TEMPLATE_TRIP_REMINDER;
  delete process.env.LEMINAI_TEMPLATE_LANGUAGE;

  try {
    const resolved = resolve_template_config("trip_reminder");
    assert.equal(resolved.is_configured, false);
    assert.match(resolved.missing_reason, /LEMINAI_TEMPLATE_TRIP_REMINDER/);
    assert.match(resolved.missing_reason, /trip_reminder/);
  } finally {
    if (prev_name !== undefined) process.env.LEMINAI_TEMPLATE_TRIP_REMINDER = prev_name;
    if (prev_lang !== undefined) process.env.LEMINAI_TEMPLATE_LANGUAGE = prev_lang;
  }
});

test("build_template_payload builds combined multi-hotel and multi-transport details", async () => {
  const quary_row = {
    quary_id: "11111111-1111-4111-8111-111111111111",
    organization_id: "22222222-2222-4222-8222-222222222222",
    branch_id: null,
    quary_no: "Q-101",
    date_from: "2027-02-10",
    date_to: "2027-02-15",
    adults: 2,
    childs: 1,
    final_amount: "45000.00",
    currency: "INR",
    status: "confirmed",
    client_name: "Aarav Sharma",
    client_phone: "9876543210",
    organization_name: "Horizon Travels",
    branch_name: null,
    itinerary_name: "Kashmir Escape",
  };

  const db = {
    async query(sql) {
      if (sql.includes("FROM quaries q")) {
        return { rows: [quary_row] };
      }
      if (sql.includes("b.kind = 'hotel'")) {
        return {
          rows: [
            {
              id: "h1",
              hotel_name: "Pine Resort",
              destination_title: "Gulmarg",
              start_date: "2027-02-10",
              end_date: "2027-02-12",
              details: { category: "Deluxe" },
              response: { rooms: "101, 102" },
            },
            {
              id: "h2",
              hotel_name: "Dal Lake Houseboat",
              destination_title: "Srinagar",
              start_date: "2027-02-12",
              end_date: "2027-02-15",
              details: { category: "Suite" },
              response: { rooms: "HB-4" },
            },
          ],
        };
      }
      if (sql.includes("b.kind = 'transport'")) {
        return {
          rows: [
            {
              id: "t1",
              start_date: "2027-02-10",
              vehicle_number: "JK01AB1234",
              details: { pickup_location: "Airport", drop_location: "Gulmarg" },
              response: { driver: "Ramesh", phone: "9876500001", registration: "JK01AB1234" },
            },
          ],
        };
      }
      return { rows: [] };
    },
  };

  const hotel_payload = await build_template_payload(db, {
    quary_id: quary_row.quary_id,
    organization_id: quary_row.organization_id,
    template_type: "hotel_accommodation_details",
  });
  assert.equal(hotel_payload.template_params.length, 4);
  assert.equal(hotel_payload.template_params[0], "Aarav Sharma");
  assert.equal(hotel_payload.template_params[1], "Q-101");
  assert.equal(hotel_payload.template_params[2], "Kashmir Escape");
  assert.match(hotel_payload.template_params[3], /Pine Resort/);
  assert.match(hotel_payload.template_params[3], /Dal Lake Houseboat/);
  assert.match(hotel_payload.template_params[3], /101, 102/);

  const transport_payload = await build_template_payload(db, {
    quary_id: quary_row.quary_id,
    organization_id: quary_row.organization_id,
    template_type: "transport_details",
  });
  assert.equal(transport_payload.template_params.length, 4);
  assert.match(transport_payload.template_params[3], /JK01AB1234/);
  assert.match(transport_payload.template_params[3], /Ramesh/);
});

test("queue_due_trip_reminders queues reminder 1 day before travel with idempotent event_key", async () => {
  const inserts = [];
  const db = {
    async query(sql, params) {
      if (sql.includes("CURRENT_DATE + INTERVAL '1 day'")) {
        return {
          rows: [
            {
              quary_id: "q-1",
              organization_id: "org-1",
              branch_id: null,
              quary_no: "Q-77",
              date_from: "2027-03-10",
              date_to: "2027-03-15",
              adults: 2,
              childs: 1,
              client_name: "Priya",
              client_phone: "9876543210",
              itinerary_name: "Goa Getaway",
            },
          ],
        };
      }
      if (sql.includes("INSERT INTO whatsapp_messages")) {
        inserts.push(params);
      }
      return { rows: [] };
    },
  };

  const count = await queue_due_trip_reminders(db);
  assert.equal(count, 1);
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0][7], "trip_reminder");
  assert.equal(inserts[0][11], "trip_reminder:q-1:2027-03-10");
  assert.equal(JSON.parse(inserts[0][9]).length, 7);
});

test("create_booking multiplies transport amount by total pax and adds to query base price", async () => {
  const query_id = "11111111-1111-4111-8111-111111111111";
  const organization_id = "22222222-2222-4222-8222-222222222222";
  const branch_id = "33333333-3333-4333-8333-333333333333";
  const resource_id = "44444444-4444-4444-8444-444444444444";
  const itinerary_id = "55555555-5555-4555-8555-555555555555";
  const client_id = "66666666-6666-4666-8666-666666666666";
  const statements = [];
  const db = {
    async query(sql, params = []) {
      statements.push({ sql, params });
      if (sql.includes("FROM quaries")) {
        return {
          rows: [{
            quary_id: query_id,
            adults: 2,
            childs: 1,
            transport: null,
            organization_id,
            branch_id,
            quary_no: "Q-01",
            status: "confirmed",
            deleted_at: null,
            client: client_id,
            itinerary_id,
            date_from: "2099-01-01",
            date_to: "2099-01-05",
            sub_total: 10000,
            final_amount: 10000,
            currency: "inr",
            today: "2098-12-31",
            organization_name: "Test Org",
            branch_name: null,
          }],
        };
      }
      if (sql.includes("FROM clients")) return { rows: [{ name: "Guest", deleted_at: null }] };
      if (sql.includes("FROM active_itineraries")) return { rows: [{ id: itinerary_id }] };
      if (sql.includes("FROM quary_destinations") || sql.includes("FROM active_hotels")) return { rows: [] };
      if (sql.includes("FROM active_transports")) {
        return {
          rows: [{
            id: resource_id,
            name: "Innova",
            vehicle_type: "SUV",
            vehicle_number: "KA01AB1234",
            phone: "9876543210",
            operator: "Operator",
            operator_phone: "9876543211",
          }],
        };
      }
      if (sql.includes("INSERT INTO bookings")) return { rows: [{ id: "booking-1" }] };
      if (sql.includes("UPDATE quaries")) {
        return { rows: [{ sub_total: 11500, final_amount: 11500 }] };
      }
      return { rows: [] };
    },
    release() {},
  };

  const originalConnect = pool.connect;
  pool.connect = async () => db;
  let status;
  let body;
  const res = {
    status(code) { status = code; return this; },
    json(data) { body = data; return data; },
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
          requirements: "3 seats",
          pickup_location: "Station",
          drop_location: "Hotel",
          amount: 500,
        },
      },
      res,
    );
  } finally {
    pool.connect = originalConnect;
  }

  assert.equal(status, 201);
  assert.deepEqual(body.query_pricing, { sub_total: 11500, final_amount: 11500 });
  const update = statements.find((s) => s.sql.includes("UPDATE quaries"));
  assert.ok(update, "should update query base price");
  assert.equal(update.params[0], 1500);
});

test("create_booking adds hotel base_price * nights to query base price for 1-night stay", async () => {
  const query_id = "11111111-1111-4111-8111-111111111111";
  const organization_id = "22222222-2222-4222-8222-222222222222";
  const branch_id = "33333333-3333-4333-8333-333333333333";
  const resource_id = "44444444-4444-4444-8444-444444444444";
  const itinerary_id = "55555555-5555-4555-8555-555555555555";
  const client_id = "66666666-6666-4666-8666-666666666666";
  const destination_id = "99999999-9999-4999-8999-999999999999";
  const statements = [];
  const db = {
    async query(sql, params = []) {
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
            quary_no: "Q-02",
            status: "confirmed",
            deleted_at: null,
            client: client_id,
            itinerary_id,
            date_from: "2099-01-01",
            date_to: "2099-01-05",
            sub_total: 12000,
            final_amount: 12000,
            currency: "inr",
            today: "2098-12-31",
            organization_name: "Test Org",
            branch_name: null,
          }],
        };
      }
      if (sql.includes("FROM clients")) return { rows: [{ name: "Guest", deleted_at: null }] };
      if (sql.includes("FROM active_itineraries")) return { rows: [{ id: itinerary_id }] };
      if (sql.includes("FROM quary_destinations")) return { rows: [{ id: destination_id, title: "Goa" }] };
      if (sql.includes("FROM active_hotels")) {
        return {
          rows: [{
            id: resource_id,
            name: "Sea View Hotel",
            phone: "9876543210",
            base_price: 3500,
            destination_id,
          }],
        };
      }
      if (sql.includes("FROM active_transports")) return { rows: [] };
      if (sql.includes("INSERT INTO bookings")) return { rows: [{ id: "booking-h1" }] };
      if (sql.includes("UPDATE quaries")) return { rows: [{ sub_total: 19000, final_amount: 19000 }] };
      return { rows: [] };
    },
    release() {},
  };

  const originalConnect = pool.connect;
  pool.connect = async () => db;
  let status;
  let body;
  const res = {
    status(code) { status = code; return this; },
    json(data) { body = data; return data; },
  };

  try {
    await create_booking(
      {
        params: { id: query_id },
        user: {
          id: "77777777-7777-4777-8777-777777777777",
          organization_id,
          branch_id,
          permissions: [{ module: "hotels", action: "create" }],
        },
        body: {
          kind: "hotel",
          request_id: "88888888-8888-4888-8888-888888888889",
          resource_id,
          destination_id,
          start_date: "2099-01-02",
          end_date: "2099-01-03",
          room_type: "Deluxe",
          meal_type: "CP",
          requirements: "1 room",
        },
      },
      res,
    );
  } finally {
    pool.connect = originalConnect;
  }

  assert.equal(status, 201);
  assert.deepEqual(body.query_pricing, { sub_total: 19000, final_amount: 19000 });
  const update = statements.find((s) => s.sql.includes("UPDATE quaries"));
  assert.ok(update);
  assert.equal(update.params[0], 7000);
});
