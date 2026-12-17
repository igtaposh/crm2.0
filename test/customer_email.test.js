import assert from "node:assert/strict";
import test from "node:test";
import { send_quary_email } from "../utils/send_quary_email.js";

test("customer email selects the configured sender and requires an API key", async (t) => {
  const original = process.env;
  process.env = { ...original, RESEND_API_KEY: "test", EMAIL_FROM: "", OTP_EMAIL_FROM: "" };
  t.after(() => { process.env = original; });

  let sender;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    sender = JSON.parse(options.body).from;
    return Response.json({ id: "test" });
  });

  const email = { to: "customer@example.com", subject: "Test", html: "Hello" };
  await send_quary_email(email);
  assert.equal(sender, "UttaraCRM@resend.dev");

  process.env.OTP_EMAIL_FROM = "otp@example.com";
  await send_quary_email(email);
  assert.equal(sender, "UttaraCRM@resend.dev");

  process.env.EMAIL_FROM = " sales@example.com ";
  await send_quary_email(email);
  assert.equal(sender, "sales@example.com");

  process.env.RESEND_API_KEY = "";
  await assert.rejects(send_quary_email(email), /RESEND_API_KEY/);
});
