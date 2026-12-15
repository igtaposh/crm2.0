import "dotenv/config";
import pg from "pg";
import fs from "node:fs/promises";

const { Pool } = pg;

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,

  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on("error", (error) => {
  console.error("PostgreSQL error:", error.message);
});

export const initializeDatabase = async () => {
  // Check for a different billing schema before running any migrations.
  const payments = await pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = 'payments'`,
  );
  if (
    payments.rowCount &&
    !payments.rows.some((row) => row.column_name === "quary_id")
  ) {
    throw new Error(
      "Incompatible payments table. Select a dedicated CRM 2.0 database.",
    );
  }

  const folder = new URL("../database/migrations/", import.meta.url);

  const files = (await fs.readdir(folder))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  for (const file of files) {
    const sql = await fs.readFile(new URL(file, folder), "utf8");
    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("COMMIT");
      console.log(`Executed: ${file}`);
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollback_error) {
        console.error(rollback_error);
      }

      throw new Error(`Migration ${file} failed: ${error.message}`);
    } finally {
      client.release();
    }
  }
};

export default pool;
