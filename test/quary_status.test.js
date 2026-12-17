import assert from "node:assert/strict";
import test from "node:test";
import { deliver_email_job } from "../utils/email_worker.js";

for (const [status, subject, message] of [
  ["confirmed", "Your booking is confirmed", "check the details"],
  ["completed", "Thank you for travelling with us", "enjoyed your trip"],
  ["cancelled", "Your booking has been cancelled", "sorry"],
]) {
  test(`customer email for a ${status} enquiry`, async () => {
    const snapshot = {
      organization: { name: "Travel Co" },
      branch: { email: "team@example.com" },
      client: { name: "A & B" },
      quary: { status, quary_no: "Q-123", destinations: [{ title: "Goa" }] },
    };
    const job = {
      id: "job-1",
      email_type: "quary_status",
      recipient: "client@example.com",
      payload: { snapshot },
    };
    const email = await deliver_email_job(job, async (options) => options);
    assert.equal(email.to, job.recipient);
    assert.equal(email.subject, `${subject} | Q-123`);
    assert.equal(email.idempotency_key, job.id);
    assert.deepEqual(email.attachments, []);
    for (const text of [message, "A &amp; B", "Goa", "team@example.com"])
      assert.ok(email.html.includes(text));
  });
}
