import pool from "../config/db.js";
import { randomInt } from "node:crypto";

export const generate_receipt_no = async (type) => {
  if (!["invoice", "quary", "payment"].includes(type)) {
    throw new Error("Invalid receipt type.");
  }

  const table =
    type === "invoice" ? "invoices" : type === "quary" ? "quaries" : "payments";

  const column =
    type === "invoice"
      ? "invoice_no"
      : type === "quary"
        ? "quary_no"
        : "payment_no";

  const prefix = type === "invoice" ? "IN" : type === "quary" ? "Q" : "P";

  for (let i = 0; i < 10; i++) {
    const date = new Date();

    const number =
      String(date.getDate()).padStart(2, "0") +
      String(date.getMonth() + 1).padStart(2, "0") +
      date.getFullYear() +
      String(date.getHours()).padStart(2, "0") +
      String(date.getMinutes()).padStart(2, "0");

    const receipt_number = prefix + number;

    const { rows } = await pool.query(
      `SELECT id FROM ${table} WHERE ${column} = $1 LIMIT 1`,
      [receipt_number],
    );

    if (rows.length === 0) {
      return receipt_number;
    }
  }

  throw new Error("Unable to generate unique receipt number.");
};
