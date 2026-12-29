import assert from "node:assert/strict";
import test from "node:test";
import pool from "../config/db.js";
import { queue_whatsapp_template_message } from "../controllers/whatsapp.js";
import { queue_message, send_whatsapp } from "../utils/whatsapp.js";

function set_env(values) {
  const previous = Object.fromEntries(
    Object.keys(values).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, values);
  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

test("LeMinAI sends a queued service text with bearer authentication", async () => {
  const restore = set_env({
    LEMINAI_API_KEY: "test-key",
    LEMINAI_API_URL: "https://leminai.example/",
  });
  let request_url;
  let request_options;
  try {
    const result = await send_whatsapp(
      {
        notification_type: "service_message",
        recipient_phone: "9876543210",
        provider_payload: { type: "text", text: { body: "Hello" } },
      },
      async (url, options) => {
        request_url = url;
        request_options = options;
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: { message_id: "wamid.test" } }),
        };
      },
    );

    assert.equal(request_url, "https://leminai.example/api/v1/messages/service");
    assert.equal(request_options.headers.Authorization, "Bearer test-key");
    assert.deepEqual(JSON.parse(request_options.body), {
      to: "919876543210",
      type: "text",
      text: { body: "Hello" },
    });
    assert.deepEqual(result, { status: "sent", id: "wamid.test" });
  } finally {
    restore();
  }
});

test("LeMinAI sends template variables and document headers in Meta format", async () => {
  const restore = set_env({
    LEMINAI_API_KEY: "test-key",
    LEMINAI_API_URL: "https://leminai.example",
    LEMINAI_TEMPLATE_LANGUAGE: "en",
    BOOKING_PUBLIC_URL: "https://crm.example/",
  });
  try {
    await send_whatsapp(
      {
        notification_type: "payment_receipt",
        campaign_name: "payment_receipt",
        recipient_phone: "9876543210",
        template_params: ["Guest", "INR 100"],
        attachment: "receipt.pdf",
        media_token: "media-token",
      },
      async (url, options) => {
        assert.equal(url, "https://leminai.example/api/v1/messages/template");
        assert.deepEqual(JSON.parse(options.body), {
          to: "919876543210",
          template_name: "payment_receipt",
          language: "en",
          components: [
            {
              type: "header",
              parameters: [
                {
                  type: "document",
                  document: {
                    link:
                      "https://crm.example/api/bookings/document/media-token",
                    filename: "receipt.pdf",
                  },
                },
              ],
            },
            {
              type: "body",
              parameters: [
                { type: "text", text: "Guest" },
                { type: "text", text: "INR 100" },
              ],
            },
          ],
        });
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: { wamid: "wamid.template" } }),
        };
      },
    );
  } finally {
    restore();
  }
});

test("LeMinAI sends query acknowledgement using named template parameters", async () => {
  const restore = set_env({
    LEMINAI_API_KEY: "test-key",
    LEMINAI_TEMPLATE_LANGUAGE: "en_US",
  });
  try {
    await send_whatsapp(
      {
        notification_type: "quary_acknowledgement",
        campaign_name: "query_received",
        recipient_phone: "9876543210",
        template_params: [
          "Q-01",
          "Guest",
          "Europe Tour",
          "2 Jan 2027",
          "8 Jan 2027",
          "2",
          "1",
        ],
      },
      async (_url, options) => {
        const body = JSON.parse(options.body);
        assert.equal(body.template_name, "query_received");
        assert.deepEqual(body.components, [
          {
            type: "header",
            parameters: [
              { type: "text", parameter_name: "number", text: "Q-01" },
            ],
          },
          {
            type: "body",
            parameters: [
              { type: "text", parameter_name: "client", text: "Guest" },
              {
                type: "text",
                parameter_name: "itinerary",
                text: "Europe Tour",
              },
              {
                type: "text",
                parameter_name: "travelfrom",
                text: "2 Jan 2027",
              },
              {
                type: "text",
                parameter_name: "travelto",
                text: "8 Jan 2027",
              },
              { type: "text", parameter_name: "adults", text: "2" },
              { type: "text", parameter_name: "children", text: "1" },
            ],
          },
        ]);
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: { wamid: "wamid.query" } }),
        };
      },
    );
  } finally {
    restore();
  }
});

test("LeMinAI falls back to the matching environment template for older queued rows", async () => {
  const restore = set_env({
    LEMINAI_API_KEY: "test-key",
    LEMINAI_TEMPLATE_LANGUAGE: "en",
    LEMINAI_TEMPLATE_PAYMENT_RECEIPT: "receipt_approved",
  });
  try {
    const result = await send_whatsapp(
      {
        notification_type: "payment_receipt",
        campaign_name: null,
        recipient_phone: "9876543210",
        template_params: [],
      },
      async (_url, options) => {
        assert.equal(
          JSON.parse(options.body).template_name,
          "receipt_approved",
        );
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: { wamid: "wamid.receipt" } }),
        };
      },
    );

    assert.deepEqual(result, { status: "sent", id: "wamid.receipt" });
  } finally {
    restore();
  }
});

test("LeMinAI reports the specific missing template configuration", async () => {
  const restore = set_env({
    LEMINAI_API_KEY: "test-key",
    LEMINAI_TEMPLATE_LANGUAGE: "en",
    LEMINAI_TEMPLATE_PAYMENT_RECEIPT: "",
  });
  try {
    const result = await send_whatsapp(
      {
        notification_type: "payment_receipt",
        recipient_phone: "9876543210",
      },
      async () => {
        assert.fail("A provider request should not run without a template name");
      },
    );

    assert.deepEqual(result, {
      status: "failed",
      reason: "LEMINAI_TEMPLATE_PAYMENT_RECEIPT is not configured.",
    });
  } finally {
    restore();
  }
});

test("LeMinAI exposes provider error codes when the response has no message", async () => {
  const restore = set_env({
    LEMINAI_API_KEY: "test-key",
    LEMINAI_TEMPLATE_LANGUAGE: "en_US",
    LEMINAI_TEMPLATE_QUARY_ACKNOWLEDGEMENT: "query_received",
  });
  try {
    const result = await send_whatsapp(
      {
        notification_type: "quary_acknowledgement",
        campaign_name: "query_received",
        recipient_phone: "9876543210",
        template_params: ["Q-01", "Guest", "Trip", "2 Jan", "8 Jan", "2", "1"],
      },
      async () => ({
        ok: false,
        status: 422,
        json: async () => ({ error: { code: "template_parameter_mismatch" } }),
      }),
    );

    assert.deepEqual(result, {
      status: "failed",
      retryable: false,
      reason: "template_parameter_mismatch",
    });
  } finally {
    restore();
  }
});

test("queued CRM notifications use their configured LeMinAI template", async () => {
  const restore = set_env({
    LEMINAI_TEMPLATE_QUARY_ACKNOWLEDGEMENT: "query_acknowledgement",
  });
  let params;
  try {
    await queue_message(
      {
        async query(sql, values) {
          assert.match(sql, /INSERT INTO whatsapp_messages/);
          params = values;
        },
      },
      {
        organization_id: "organization-id",
        branch_id: "branch-id",
        quary_id: "query-id",
      },
      "quary_acknowledgement",
      "Guest",
      "9876543210",
      ["Q-01", "Guest", "Europe Tour", "2 Jan 2027", "8 Jan 2027", "2", "1"],
      "event-key",
    );

    assert.equal(params[10], "query_acknowledgement");
  } finally {
    restore();
  }
});

test("LeMinAI marks out-of-window service messages as permanent failures", async () => {
  const restore = set_env({ LEMINAI_API_KEY: "test-key" });
  try {
    const result = await send_whatsapp(
      {
        notification_type: "service_message",
        recipient_phone: "9876543210",
        provider_payload: { type: "text", text: { body: "Hello" } },
      },
      async () => ({
        ok: false,
        status: 422,
        json: async () => ({
          error: "outside_session_window",
          message: "Outside the 24-hour window.",
        }),
      }),
    );

    assert.deepEqual(result, {
      status: "failed",
      retryable: false,
      reason: "Outside the 24-hour window. (outside_session_window)",
    });
  } finally {
    restore();
  }
});

test("LeMinAI send endpoint queues a configured template for the query's customer", async () => {
  const restore = set_env({
    LEMINAI_API_KEY: "test-key",
    LEMINAI_TEMPLATE_LANGUAGE: "en",
    LEMINAI_TEMPLATE_QUARY_ACKNOWLEDGEMENT: "query_acknowledgement",
  });
  const original_query = pool.query;
  const statements = [];
  pool.query = async (sql, params) => {
    statements.push({ sql, params });
    if (sql.includes("FROM quaries q")) {
      return {
        rows: [{
          id: "query-id",
          organization_id: "organization-id",
          branch_id: "branch-id",
          name: "Guest",
          phone: "9876543210",
        }],
      };
    }
    return { rows: [{ id: "message-id", status: "generated" }] };
  };

  let status;
  let response_body;
  const req = {
    body: {
      quary_id: "11111111-1111-4111-8111-111111111111",
      template_type: "quary_acknowledgement",
      template_params: [
        "Q-01",
        "Guest",
        "Europe Tour",
        "2 Jan 2027",
        "8 Jan 2027",
        "2",
        "1",
      ],
    },
    user: {
      organization_id: "organization-id",
      branch_id: "branch-id",
    },
    get: () => "send-once",
  };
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
    await queue_whatsapp_template_message(req, res);
  } finally {
    pool.query = original_query;
    restore();
  }

  assert.equal(status, 202);
  assert.deepEqual(response_body, {
    success: true,
    id: "message-id",
    status: "generated",
  });
  assert.match(statements[0].sql, /c\.organization_id = q\.organization_id/);
  assert.equal(statements[0].params[1], "organization-id");
  assert.equal(statements[0].params[2], "branch-id");
  assert.equal(statements[1].params[4], "9876543210");
  assert.equal(statements[1].params[5], "quary_acknowledgement");
  assert.deepEqual(JSON.parse(statements[1].params[7]), req.body.template_params);
  assert.equal(statements[1].params[8], "query_acknowledgement");
});
