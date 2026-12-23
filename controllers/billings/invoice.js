import pool from "../../config/db.js";
import { generate_invoice_pdf } from "../../utils/generate_invoice_pdf.js";

export const list_invoices = async (req, res) => {
  const organization_id = req.user.organization_id;

  try {
    const result = await pool.query(
      `SELECT
         i.*,
         q.quary_no, q.deleted_at AS quary_no_deleted_at,
         c.name AS client_name, c.deleted_at AS client_name_deleted_at,
         c.phone AS client_phone,
         b.branch_name,
         COALESCE(u.name, i.deleted_user_name || ' (No longer available)') AS fulfield_by_name
       FROM invoices i
       JOIN quaries q ON q.id = i.quary_id
         AND q.organization_id = i.organization_id
       JOIN clients c ON c.id = i.client
         AND c.organization_id = i.organization_id
       LEFT JOIN branches b ON b.id = i.branch_id
         AND b.organization_id = i.organization_id
       LEFT JOIN users u ON u.id = i.fulfield_by
         AND u.organization_id = i.organization_id
       WHERE i.organization_id = $1
       ORDER BY i.created_at DESC`,
      [organization_id],
    );

    return res.status(200).json({
      success: true,
      message: "Invoices fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  }
};

export const get_invoice = async (req, res) => {
  const { id } = req.params;

  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid invoice ID.",
      });
    }

    const invoice = await pool.query(
      `SELECT * FROM invoices
       WHERE id = $1 AND organization_id = $2`,
      [id, organization_id],
    );

    if (!invoice.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Invoice not found.",
      });
    }

    const client = await pool.query(
      `SELECT * FROM clients
       WHERE id = $1 AND organization_id = $2`,
      [invoice.rows[0].client, organization_id],
    );

    const quary = await pool.query(
      `SELECT * FROM quaries
       WHERE id = $1 AND organization_id = $2`,
      [invoice.rows[0].quary_id, organization_id],
    );

    const branch = await pool.query(
      `SELECT * FROM branches
       WHERE id = $1 AND organization_id = $2`,
      [invoice.rows[0].branch_id, organization_id],
    );

    const organization = await pool.query(
      `SELECT id, name, email, phone, gstin
       FROM organizations WHERE id = $1`,
      [organization_id],
    );

    const user = await pool.query(
      `SELECT id, name FROM users
       WHERE id = $1 AND organization_id = $2`,
      [invoice.rows[0].fulfield_by, organization_id],
    );

    const payment = await pool.query(
      `SELECT
         id,
         payment_no,
         type,
         payment_method,
         amount,
         currency,
         status,
         created_at,
         completed_at
       FROM payments
       WHERE payment_no = $1
       AND organization_id = $2
       AND quary_id = $3
       AND type = 'credit'`,
      [invoice.rows[0].payment_no, organization_id, invoice.rows[0].quary_id],
    );

    return res.status(200).json({
      success: true,
      message: "Invoice fetched successfully.",
      data: {
        invoice: invoice.rows[0],
        client: client.rows[0] || null,
        quary: quary.rows[0] || null,
        branch: branch.rows[0] || null,
        organization: organization.rows[0] || null,
        fulfield_by: user.rows[0] || (invoice.rows[0].deleted_user_name
          ? { id: null, name: invoice.rows[0].deleted_user_name + " (No longer available)" }
          : null),
        payment: payment.rows[0] || null,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  }
};

export const download_invoice_pdf = async (req, res) => {
  const { id } = req.params;
  const organization_id = req.user.organization_id;

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      id,
    )
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid invoice ID.",
    });
  }

  try {
    const result = await pool.query(
      `SELECT * FROM invoices WHERE id = $1 AND organization_id = $2`,
      [id, organization_id],
    );
    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Invoice not found.",
      });
    }

    const invoice = result.rows[0];
    const [client, quary, branch, organization, user, payment] =
      await Promise.all([
        pool.query(
          "SELECT * FROM clients WHERE id=$1 AND organization_id=$2",
          [invoice.client, organization_id],
        ),
        pool.query(
          `SELECT q.*, itinerary.name AS itinerary_name
           FROM quaries q
           LEFT JOIN itineraries itinerary ON itinerary.id=q.itinerary_id
             AND itinerary.organization_id=q.organization_id
           WHERE q.id=$1 AND q.organization_id=$2`,
          [invoice.quary_id, organization_id],
        ),
        pool.query(
          "SELECT * FROM branches WHERE id=$1 AND organization_id=$2",
          [invoice.branch_id, organization_id],
        ),
        pool.query("SELECT * FROM organizations WHERE id=$1", [organization_id]),
        pool.query(
          "SELECT id,name FROM users WHERE id=$1 AND organization_id=$2",
          [invoice.fulfield_by, organization_id],
        ),
        pool.query(
          `SELECT
             id, payment_no, type, payment_method, amount, currency, status,
             created_at, completed_at
           FROM payments
           WHERE payment_no=$1 AND organization_id=$2
             AND quary_id=$3 AND type='credit'`,
          [invoice.payment_no, organization_id, invoice.quary_id],
        ),
      ]);

    const pdf = await generate_invoice_pdf({
      invoice,
      client: client.rows[0] || {},
      quary: quary.rows[0] || {},
      branch: branch.rows[0] || {},
      organization: organization.rows[0] || {},
      fulfield_by: user.rows[0] || {},
      payment: payment.rows[0] || {},
    });
    const safeNumber = String(invoice.payment_no || invoice.id).replace(
      /[^a-zA-Z0-9_-]/g,
      "_",
    );
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Invoice-${safeNumber}.pdf"`,
    );
    return res.send(pdf);
  } catch (error) {
    console.error("Invoice PDF download failed:", error);
    return res.status(500).json({
      success: false,
      message: "Could not generate invoice PDF.",
    });
  }
};

export const get_invoice_by_payment_no = async (req, res) => {
  const { payment_no } = req.params;

  const organization_id = req.user.organization_id;

  try {
    if (
      typeof payment_no !== "string" ||
      !payment_no.trim() ||
      payment_no.length > 200
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment number.",
      });
    }

    const result = await pool.query(
      `SELECT * FROM invoices
       WHERE payment_no = $1
       AND organization_id = $2`,
      [payment_no, organization_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Invoice not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Invoice fetched successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  }
};

export const get_quary_invoices = async (req, res) => {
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

    const result = await pool.query(
      `SELECT * FROM invoices
       WHERE quary_id = $1
       AND organization_id = $2
       ORDER BY created_at DESC`,
      [quary_id, organization_id],
    );

    return res.status(200).json({
      success: true,
      message: "Quary invoices fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  }
};

export const get_client_invoices = async (req, res) => {
  const { client_id } = req.params;

  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        client_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid client ID.",
      });
    }

    const result = await pool.query(
      `SELECT * FROM invoices
       WHERE client = $1
       AND organization_id = $2
       ORDER BY created_at DESC`,
      [client_id, organization_id],
    );

    return res.status(200).json({
      success: true,
      message: "Client invoices fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error.",
    });
  }
};
