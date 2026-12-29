import pool from "../../config/db.js";
import { randomUUID } from "node:crypto";
import { queue_email_job } from "../../utils/email_jobs.js";
import { queue_message } from "../../utils/whatsapp.js";
import { build_template_payload } from "../../utils/whatsapp_data.js";
import {
  get_itinerary_pdf_snapshot,
  get_payment_email_snapshot,
  get_quary_email_snapshot,
} from "../../utils/customer_email_data.js";
import { generate_receipt_no } from "../../utils/random_number.js";

export const update_quary_payment = async (req, res) => {
  const { id } = req.params;

  const { payment_status, payment_method, amount, idempotency_key, notes } =
    req.body;

  const organization_id = req.user.organization_id;
  const user_id = req.user.id;

  let db;

  try {
    // Validate quary ID
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid quary ID.",
      });
    }

    // Validate payment status
    if (
      !["paid", "partial", "refunded", "completed"].includes(payment_status)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment status.",
      });
    }

    // Validate payment method
    if (
      !["cash", "upi", "neft", "rtgs", "cheque", "gateway"].includes(
        payment_method,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment method.",
      });
    }

    // Validate idempotency key
    if (
      typeof idempotency_key !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        idempotency_key,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid idempotency key.",
      });
    }

    // Validate payment amount
    if (
      typeof amount !== "number" ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > 9999999999.99 ||
      !/^\d+(\.\d{1,2})?$/.test(String(amount))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment amount.",
      });
    }

    // Validate notes
    if (notes != null && typeof notes !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid notes.",
      });
    }

    const transaction_type = payment_status === "refunded" ? "debit" : "credit";

    db = await pool.connect();

    await db.query("BEGIN");

    // Check and lock quary
    const quary = await db.query(
      `SELECT * FROM active_quaries
       WHERE id = $1 AND organization_id = $2
       FOR UPDATE`,
      [id, organization_id],
    );

    if (!quary.rowCount) {
      await db.query("ROLLBACK");

      return res.status(404).json({
        success: false,
        message: "Quary not found.",
      });
    }

    const quary_data = quary.rows[0];

    // Check user
    const user = await db.query(
      `SELECT id FROM users
       WHERE id = $1 AND organization_id = $2`,
      [user_id, organization_id],
    );

    if (!user.rowCount) {
      await db.query("ROLLBACK");

      return res.status(403).json({
        success: false,
        message: "Invalid user.",
      });
    }

    // Check duplicate payment
    const existing_payment = await db.query(
      `SELECT * FROM payments
       WHERE quary_id = $1
       AND idempotency_key = $2
       AND organization_id = $3`,
      [id, idempotency_key, organization_id],
    );

    // Calculate total credited and debited amounts
    const balance = await db.query(
      `SELECT
         COALESCE(SUM(amount) FILTER (
           WHERE type = 'credit'
         ), 0) AS total_credited,

         COALESCE(SUM(amount) FILTER (
           WHERE type = 'debit'
         ), 0) AS total_debited

       FROM payments
       WHERE quary_id = $1
       AND organization_id = $2
       AND status = 'success'`,
      [id, organization_id],
    );

    // Convert amounts into paise
    const total_credited = Math.round(
      Number(balance.rows[0].total_credited) * 100,
    );

    const total_debited = Math.round(
      Number(balance.rows[0].total_debited) * 100,
    );

    const total_paid = total_credited - total_debited;

    const final_amount =
      quary_data.final_amount == null
        ? null
        : Math.round(Number(quary_data.final_amount) * 100);

    const due_amount = final_amount === null ? null : final_amount - total_paid;

    const payment_amount = Math.round(amount * 100);

    // Return existing payment if already recorded
    if (existing_payment.rowCount) {
      const payment = existing_payment.rows[0];

      if (
        Number(payment.amount) !== amount ||
        payment.payment_method !== payment_method ||
        payment.type !== transaction_type ||
        (payment.notes || null) !== (notes || null)
      ) {
        await db.query("ROLLBACK");

        return res.status(409).json({
          success: false,
          message: "Idempotency key already used.",
        });
      }

      if (payment.status !== "success") {
        await db.query("ROLLBACK");

        return res.status(409).json({
          success: false,
          message: "Payment already exists but is not successful.",
        });
      }

      const invoice = await db.query(
        `SELECT * FROM invoices
         WHERE payment_no = $1
         AND organization_id = $2
         AND quary_id = $3`,
        [payment.payment_no, organization_id, id],
      );

      await db.query("ROLLBACK");

      return res.status(200).json({
        success: true,
        message: "Payment already recorded.",
        data: {
          quary: quary_data,
          payment,
          invoice: invoice.rows[0] || null,
          total_paid: total_paid / 100,
          due_amount: due_amount === null ? null : due_amount / 100,
        },
      });
    }

    const previous_successful_credit = await db.query(
      `SELECT 1
       FROM payments
       WHERE quary_id = $1
         AND organization_id = $2
         AND type = 'credit'
         AND status = 'success'
       LIMIT 1`,
      [id, organization_id],
    );
    const first_successful_credit =
      transaction_type === "credit" && !previous_successful_credit.rowCount;

    // Prevent payment on cancelled quary
    if (quary_data.status === "cancelled" && transaction_type === "credit") {
      await db.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message: "Cannot receive payment for a cancelled quary.",
      });
    }

    // Check quary pricing
    if (
      final_amount === null ||
      !Number.isSafeInteger(final_amount) ||
      final_amount < 0
    ) {
      await db.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message: "Please update quary pricing first.",
      });
    }

    // Check existing payment balance
    if (
      !Number.isSafeInteger(total_credited) ||
      !Number.isSafeInteger(total_debited) ||
      total_paid < 0 ||
      total_paid > final_amount
    ) {
      await db.query("ROLLBACK");

      return res.status(409).json({
        success: false,
        message: "Invalid existing payment balance.",
      });
    }

    // Prevent overpayment
    if (transaction_type === "credit" && payment_amount > due_amount) {
      await db.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message: "Payment amount exceeds the due amount.",
      });
    }

    // Prevent excessive refund
    if (transaction_type === "debit" && payment_amount > total_paid) {
      await db.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message: "Refund amount exceeds the paid amount.",
      });
    }

    // Calculate new paid and due amounts
    const new_total_paid =
      transaction_type === "credit"
        ? total_paid + payment_amount
        : total_paid - payment_amount;

    const new_due_amount = final_amount - new_total_paid;

    // Validate full payment
    if (
      ["paid", "completed"].includes(payment_status) &&
      new_due_amount !== 0
    ) {
      await db.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message: "Full payment has not been received.",
      });
    }

    // Validate partial payment
    if (payment_status === "partial" && new_due_amount <= 0) {
      await db.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message: "Full payment received. Select paid status.",
      });
    }

    // Generate payment number
    const payment_no = await generate_receipt_no('payment')

    // Create payment transaction
    const payment = await db.query(
      `INSERT INTO payments
       (
         organization_id,
         branch_id,
         quary_id,
         idempotency_key,
         payment_no,
         payment_method,
         type,
         fulfield_by,
         amount,
         currency,
         status,
         notes,
         completed_at
       )
       VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, $9, $10,
         'success', $11, NOW()
       )
       RETURNING *`,
      [
        organization_id,
        quary_data.branch_id,
        id,
        idempotency_key,
        payment_no,
        payment_method,
        transaction_type,
        user_id,
        amount,
        quary_data.currency?.toUpperCase() || "INR",
        notes || null,
      ],
    );

    // Update quary payment details
    const result = await db.query(
      `UPDATE active_quaries SET
         payment_status = $1,
         payment_method = $2,
         updated_at = NOW()
       WHERE id = $3
       AND organization_id = $4
       RETURNING *`,
      [payment_status, payment_method, id, organization_id],
    );

    // Create invoice for credited payments
    let invoice = null;

    if (transaction_type === "credit") {
      const invoice_result = await db.query(
        `INSERT INTO invoices
         (
           organization_id,
           branch_id,
           quary_id,
           fulfield_by,
           client,
           payment_no,
           amount,
           payment_method,
           due_amount,
           currency,
           notes
         )
         VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9, $10, $11
         )
         RETURNING *`,
        [
          organization_id,
          quary_data.branch_id,
          id,
          user_id,
          quary_data.client,
          payment_no,
          amount,
          payment_method,
          new_due_amount / 100,
          quary_data.currency?.toUpperCase() || "INR",
          notes || null,
        ],
      );

      invoice = invoice_result.rows[0];

      const email_snapshot = await get_quary_email_snapshot(
        db,
        organization_id,
        id,
      );
      const payment_snapshot = await get_payment_email_snapshot(
        db,
        email_snapshot,
        {
          payment: payment.rows[0],
          invoice,
          previous_total_received: total_paid / 100,
          total_received: new_total_paid / 100,
        },
      );

      if (first_successful_credit) {
        const itinerary_snapshot = await get_itinerary_pdf_snapshot(
          db,
          payment_snapshot,
        );

        await queue_email_job(db, {
          organization_id,
          quary_id: id,
          payment_no,
          email_type: "first_payment",
          idempotency_key: `payment:${payment_no}:first`,
          recipient: email_snapshot.client.email,
          payload: {
            snapshot: payment_snapshot,
            itinerary_document: itinerary_snapshot.available
              ? itinerary_snapshot.data
              : null,
          },
        });

        if (!itinerary_snapshot.available) {
          await queue_email_job(db, {
            organization_id,
            quary_id: id,
            payment_no,
            email_type: "itinerary_followup",
            idempotency_key: `quary:${id}:itinerary:${payment_no}`,
            recipient: email_snapshot.client.email,
            payload: {
              snapshot: payment_snapshot,
              itinerary_document: null,
              unavailable_reason: itinerary_snapshot.reason,
            },
            status: "waiting_itinerary",
          });
        }
      } else {
        await queue_email_job(db, {
          organization_id,
          quary_id: id,
          payment_no,
          email_type: "payment_receipt",
          idempotency_key: `payment:${payment_no}:receipt`,
          recipient: email_snapshot.client.email,
          payload: { snapshot: payment_snapshot },
        });
      }
    }

    if (transaction_type === "debit") {
      const wa_payload = await build_template_payload(db, {
        quary_id: id,
        organization_id,
        branch_id: quary_data.branch_id,
        template_type: "refund_confirmation",
        payment_id: payment.rows[0].id,
      });
      if (!wa_payload.error && wa_payload.recipient_phone) {
        await queue_message(
          db,
          {
            organization_id,
            branch_id: quary_data.branch_id,
            quary_id: id,
          },
          "refund_confirmation",
          wa_payload.recipient_name,
          wa_payload.recipient_phone,
          wa_payload.template_params,
          `refund_confirmation:${payment_no}`,
        );
      }
    }

    await db.query("COMMIT");

    return res.status(200).json({
      success: true,
      message:
        transaction_type === "debit"
          ? "Refund recorded successfully."
          : "Payment recorded successfully.",
      data: {
        quary: result.rows[0],
        payment: payment.rows[0],
        invoice,
        total_credited:
          (total_credited +
            (transaction_type === "credit" ? payment_amount : 0)) /
          100,
        total_refunded:
          (total_debited +
            (transaction_type === "debit" ? payment_amount : 0)) /
          100,
        total_paid: new_total_paid / 100,
        due_amount: new_due_amount / 100,
      },
    });
  } catch (error) {
    if (db) {
      try {
        await db.query("ROLLBACK");
      } catch (rollback_error) {
        console.error(rollback_error);
      }
    }

    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  } finally {
    if (db) {
      db.release();
    }
  }
};

export const get_quary_payment_summary = async (req, res) => {
  const { quary_id } = req.params;

  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        quary_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid quary ID.",
      });
    }

    const quary = await pool.query(
      `SELECT id, quary_no, final_amount, currency
       FROM quaries
       WHERE id = $1 AND organization_id = $2`,
      [quary_id, organization_id],
    );

    if (!quary.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Quary not found.",
      });
    }

    const result = await pool.query(
      `SELECT
         COALESCE(SUM(amount) FILTER (
           WHERE type = 'credit'
         ), 0) AS total_credited,

         COALESCE(SUM(amount) FILTER (
           WHERE type = 'debit'
         ), 0) AS total_refunded

       FROM payments
       WHERE quary_id = $1
       AND organization_id = $2
       AND status = 'success'`,
      [quary_id, organization_id],
    );

    const total_credited = Math.round(
      Number(result.rows[0].total_credited) * 100,
    );

    const total_refunded = Math.round(
      Number(result.rows[0].total_refunded) * 100,
    );

    const final_amount =
      quary.rows[0].final_amount == null
        ? null
        : Math.round(Number(quary.rows[0].final_amount) * 100);

    const total_paid = total_credited - total_refunded;

    const due_amount = final_amount === null ? null : final_amount - total_paid;

    return res.status(200).json({
      success: true,
      message: "Payment summary fetched successfully.",
      data: {
        quary_id,
        quary_no: quary.rows[0].quary_no,
        currency: quary.rows[0].currency,
        final_amount: final_amount === null ? null : final_amount / 100,
        total_credited: total_credited / 100,
        total_refunded: total_refunded / 100,
        total_paid: total_paid / 100,
        due_amount: due_amount === null ? null : due_amount / 100,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  }
};

export const list_payments = async (req, res) => {
  const organization_id = req.user.organization_id;

  try {
    const result = await pool.query(
      `SELECT
         p.*,
         q.quary_no, q.deleted_at AS quary_no_deleted_at,
         c.client_type,
         c.name AS client_name, c.deleted_at AS client_name_deleted_at,
         b.branch_name,
         COALESCE(u.name, p.deleted_user_name || ' (No longer available)') AS fulfield_by_name
       FROM payments p

       JOIN quaries q ON q.id = p.quary_id
         AND q.organization_id = p.organization_id

       JOIN clients c ON c.id = q.client
         AND c.organization_id = p.organization_id

       LEFT JOIN branches b ON b.id = p.branch_id
         AND b.organization_id = p.organization_id

       LEFT JOIN users u ON u.id = p.fulfield_by
         AND u.organization_id = p.organization_id

       WHERE p.organization_id = $1
       ORDER BY p.created_at DESC`,
      [organization_id],
    );

    return res.status(200).json({
      success: true,
      message: "Payments fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  }
};
