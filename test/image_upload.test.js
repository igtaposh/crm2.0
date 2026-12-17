import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import cloudinary from "../config/cloudinary.js";
if (process.env.IMAGE_TEST_SOCKET) {
  process.env.DB_HOST = process.env.IMAGE_TEST_SOCKET;
  process.env.DB_NAME = "postgres";
  process.env.DB_USER = process.env.USER;
  process.env.DB_PORT = "5432";
}
const { ImageError, save_with_images } =
  await import("../utils/image_upload.js");

const secret = "unit-test-secret";
cloudinary.config({ api_secret: secret });
const user = { id: randomUUID(), organization_id: randomUUID() };
const public_id = `crm/${user.organization_id}/destinations/${randomUUID()}`;
const version = 123;
const signature = cloudinary.utils.api_sign_request(
  { public_id, version },
  secret,
);
const proof = { public_id, version, signature };
const image = {
  public_id,
  version,
  format: "jpg",
  bytes: 1234,
  resource_type: "image",
  type: "upload",
  secure_url: "https://example.com/verified.jpg",
};
const body = { cover_image_link: image.secure_url, image_uploads: [proof] };

test("rejects invalid proofs and nonmatching Cloudinary resources before saving", async (t) => {
  const db = { query: async () => ({ rowCount: 1 }) };
  const save = () => assert.fail("unexpected write");
  const reject = (payload) =>
    assert.rejects(
      save_with_images(
        { params: {}, user, body: payload },
        "destinations",
        save,
        db,
      ),
      ImageError,
    );
  const resource = t.mock.method(cloudinary.api, "resource", async () => image);
  await reject({ cover_image_link: image.secure_url });
  for (const change of [
    { version: 1 },
    { signature: "0".repeat(40) },
    { public_id: "other" },
  ])
    await reject({ ...body, image_uploads: [{ ...proof, ...change }] });
  assert.equal(resource.mock.callCount(), 0);
  await reject({ ...body, cover_image_link: "https://example.com/forged.jpg" });
  for (const change of [
    { bytes: 5242881 },
    { type: "private" },
    { resource_type: "video" },
    { format: "svg" },
    { version: 124 },
    { public_id: "other" },
  ]) {
    resource.mock.mockImplementation(async () => ({ ...image, ...change }));
    await reject(body);
  }
});

test(
  "concurrent consumption, replacement and cleanup",
  {
    skip: !process.env.IMAGE_TEST_SOCKET,
  },
  async (t) => {
    // Use only a dedicated, freshly migrated test cluster.
    process.env.DB_HOST = process.env.IMAGE_TEST_SOCKET;
    const { default: pool } = await import("../config/db.js");
    assert.equal(pool.options.host, process.env.IMAGE_TEST_SOCKET);
    t.after(() => pool.end());
    const { create_destination, update_destination } =
      await import("../controllers/masters/destination.js");
    const { cleanup_images } = await import("../utils/image_cleanup.js");
    const { sign_upload } = await import("../controllers/image_upload.js");
    cloudinary.config({ cloud_name: "test", api_key: "test" });
    const request = async (controller, payload, id, actor = user) => {
      const res = {
        status(code) {
          this.code = code;
          return this;
        },
        json(data) {
          return { code: this.code || 200, ...data };
        },
      };
      return controller({ user: actor, body: payload, params: { id } }, res);
    };
    const preset = t.mock.method(cloudinary.api, "upload_preset", async () => ({
      unsigned: true,
    }));
    assert.equal(
      (await request(sign_upload, { purpose: "destinations" })).code,
      503,
    );
    preset.mock.mockImplementation(async () => ({ unsigned: false }));
    await pool.query(
      "INSERT INTO organizations (id, name, slug) VALUES ($1, 'Test', $1::uuid::text)",
      [user.organization_id],
    );
    const branch_id = randomUUID();
    await pool.query(
      `INSERT INTO branches (id,organization_id,branch_name,slug,city,state)
     VALUES ($1,$2,'test','test','test','test')`,
      [branch_id, user.organization_id],
    );
    const url = (id) => `https://example.com/${id}.jpg`;
    t.mock.method(cloudinary.api, "resource", async (id) => ({
      ...image,
      public_id: id,
      secure_url: url(id),
    }));
    async function issue(record_id) {
      const { data } = await request(sign_upload, {
        purpose: "destinations",
        record_id,
      });
      assert.equal(data.overwrite, false);
      assert.equal(data.api_secret, undefined);
      const { public_id } = data;
      return {
        cover_image_link: url(public_id),
        image_uploads: [
          {
            public_id,
            version,
            signature: cloudinary.utils.api_sign_request(
              { public_id, version },
              secret,
            ),
          },
        ],
      };
    }
    const payload = {
      branch_id,
      title: "Test",
      state: "Test",
      latitude: 1,
      longitude: 2,
      description: "Test",
      ...(await issue()),
    };
    assert.equal(
      (
        await request(create_destination, payload, undefined, {
          ...user,
          id: randomUUID(),
        })
      ).code,
      400,
    );
    const results = await Promise.all([
      request(create_destination, payload),
      request(create_destination, payload),
    ]);
    assert.deepEqual(results.map((r) => r.code).sort(), [201, 400]);
    const { id } = results.find((r) => r.success).data;
    const update = (data) => request(update_destination, data, id);
    const next = await issue(id);
    await assert.rejects(
      save_with_images(
        { user, params: { id }, body: next },
        "destinations",
        async (db, cover) => {
          await db.query(
            "UPDATE destinations SET cover_image_link = $1 WHERE id = $2",
            [cover, id],
          );
          throw new Error("rollback");
        },
      ),
      /rollback/,
    );
    assert.equal(
      (await update({ notes: "Preserved" })).data.cover_image_link,
      payload.cover_image_link,
    );
    assert.equal(
      (await update({ ...next, images_link: [payload.cover_image_link] })).code,
      200,
    );
    const destroy = t.mock.method(cloudinary.uploader, "destroy", async () => ({
      result: "ok",
    }));
    await cleanup_images();
    assert.equal(destroy.mock.callCount(), 0);
    assert.equal(
      (await update({ images_link: [] })).data.cover_image_link,
      next.cover_image_link,
    );
    await cleanup_images();
    assert.equal(
      destroy.mock.calls[0].arguments[0],
      payload.image_uploads[0].public_id,
    );
    const replacements = await Promise.all([issue(id), issue(id)]);
    const saved = await Promise.all(replacements.map(update));
    assert.ok(saved.every((r) => r.success));
    const current = (await update({ notes: "Unchanged" })).data
      .cover_image_link;
    await cleanup_images();
    assert.equal(destroy.mock.callCount(), 3);
    assert.ok(
      destroy.mock.calls.every((call) => url(call.arguments[0]) !== current),
    );
  },
);
