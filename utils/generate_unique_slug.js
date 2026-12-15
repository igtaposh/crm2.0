import { randomInt } from "node:crypto";
import pool from "../config/db.js";

const slug_tables = {
  organizations: "global",
  users: "organization",
  branches: "organization",
  destinations: "branch",
  hotel_vendors: "branch",
  hotels: "branch",
  transport_operators: "branch",
  transports: "branch",
  policies: "branch",
  terms: "branch",
  clients: "branch",
  itineraries: "branch",
};

export const generateUniqueSlug = async ({
  name,
  table,
  organization_id,
  branch_id,
  db = pool,
}) => {
  if (!Object.prototype.hasOwnProperty.call(slug_tables, table)) {
    throw new Error("Unsupported slug table.");
  }
  const scope = slug_tables[table];
  if (scope !== "global" && !organization_id) {
    throw new Error("Organization ID is required to generate this slug.");
  }
  if (typeof name !== "string" || !name.trim()) {
    throw new Error("Invalid name.");
  }

  const base_slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s-]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (!base_slug) {
    throw new Error("Unable to generate slug.");
  }

  let slug = base_slug;

  while (true) {
    const values = [slug];
    let query = `SELECT 1 FROM ${table} WHERE slug = $1`;

    if (scope !== "global") {
      values.push(organization_id);
      query += ` AND organization_id = $${values.length}`;
    }

    if (scope === "branch") {
      values.push(branch_id || null);
      query += ` AND branch_id IS NOT DISTINCT FROM $${values.length}`;
    }

    const result = await db.query(`${query} LIMIT 1`, values);
    if (result.rowCount === 0) {
      return slug;
    }

    slug = `${base_slug}-${randomInt(1000, 10000)}`;
  }
};
