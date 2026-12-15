import pool from "../../config/db.js";

export const list_organization_profile = async (req, res) => {
  const { organization_id } = req.user;
  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        organization_id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid organization ID.",
      });
    }
    const result = await pool.query(
      `SELECT * FROM organizations WHERE id = $1 AND status = 'active'`,
      [organization_id],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "No organization found with this ID.",
      });
    }
    return res.status(200).json({
      success: true,
      message: "Organization data fetched successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const request_organization_update = async (req, res) => {
  const { organization_id } = req.user;

  const {
    legal_name,
    name,
    email,
    phone,
    website,
    gstin,
    pan,
    currency,
    timezone,
  } = req.body;

  try {
    const requestedData = {};

    if (
      !legal_name &&
      !name &&
      !email &&
      !phone &&
      !website &&
      !gstin &&
      !pan &&
      !currency &&
      !timezone
    ) {
      return res.status(400).json({
        success: false,
        message: "Update request fields cannot be empty.",
      });
    }

    if (legal_name != null) {
      if (typeof legal_name !== "string" || !legal_name.trim()) {
        return res.status(400).json({
          success: false,
          message: "Invalid legal name.",
        });
      }

      Object.assign(requestedData, { legal_name: legal_name.trim() });
    }

    if (name != null) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({
          success: false,
          message: "Invalid organization name.",
        });
      }
    }

    if (name != null) requestedData.name = name.trim();

    if (email != null) {
      if (
        typeof email !== "string" ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid email address.",
        });
      }

      Object.assign(requestedData, { email: email.trim().toLowerCase() });
    }

    if (phone != null) {
      if (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone)) {
        return res.status(400).json({
          success: false,
          message: "Invalid phone number.",
        });
      }

      Object.assign(requestedData, { phone: phone });
    }

    if (pan != null) {
      if (typeof pan !== "string" || !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
        return res.status(400).json({
          success: false,
          message: "Invalid PAN number.",
        });
      }

      Object.assign(requestedData, { pan: pan });
    }

    if (gstin != null) {
      if (
        typeof gstin !== "string" ||
        !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid GSTIN number.",
        });
      }

      Object.assign(requestedData, { gstin: gstin });
    }

    if (currency != null) {
      if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
        return res.status(400).json({
          success: false,
          message: "Invalid currency code.",
        });
      }

      Object.assign(requestedData, { currency: currency });
    }

    if (website != null) {
      try {
        if (typeof website !== "string") {
          throw new Error("Invalid website.");
        }

        const url = new URL(website);

        if (!["http:", "https:"].includes(url.protocol)) {
          throw new Error("Invalid protocol.");
        }

        Object.assign(requestedData, { website: website.trim() });
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid website URL.",
        });
      }
    }

    if (timezone != null) {
      try {
        if (typeof timezone !== "string" || !timezone.trim()) {
          throw new Error("Invalid timezone.");
        }

        new Intl.DateTimeFormat("en", {
          timeZone: timezone,
        });

        Object.assign(requestedData, { timezone: timezone });
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid timezone.",
        });
      }
    }

    const existing_request = await pool.query(
      `SELECT status FROM organization_update_requests WHERE organization_id = $1 AND status = 'pending'`,
      [organization_id],
    );
    if (existing_request.rowCount !== 0) {
      return res.status(400).json({
        success: false,
        message: "An update request is already pending.",
      });
    }

    const requestResult = await pool.query(
      `INSERT INTO organization_update_requests ( organization_id, requested_data ) VALUES ($1, $2) RETURNING *`,
      [organization_id, JSON.stringify(requestedData)],
    );

    return res.status(201).json({
      success: true,
      message: "Organization update request submitted successfully.",
      data: requestResult.rows[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

export const list_my_organization_update_requests = async (req, res) => {
  const { organization_id } = req.user;
  try {
    const { rows } = await pool.query(
      `SELECT * FROM organization_update_requests WHERE organization_id = $1`,
      [organization_id],
    );

    if (rows.length == 0) {
      return res.status(404).json({
        message: "No update requests found.",
        success: false,
        data: rows,
      });
    }
    return res.status(200).json({
      message: "All the request fetched successfully.",
      success: true,
      data: rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const cancel_request_organization_update = async (req, res) => {
  const request_id = req.params.id;
  const { remark } = req.body;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        request_id,
      )
    ) {
      return res.status(400).json({ success: false, message: "Invalid ID." });
    }
    if (remark != null && typeof remark !== "string") {
      return res
        .status(400)
        .json({ success: false, message: "Invalid remark." });
    }
    const result = await pool.query(
      `UPDATE organization_update_requests SET status = 'cancelled', remark = $1, updated_at = NOW()
       WHERE id = $2 AND organization_id = $3 AND status = 'pending'`,
      [remark || null, request_id, req.user.organization_id],
    );
    if (!result.rowCount) {
      return res
        .status(404)
        .json({ success: false, message: "Pending request not found." });
    }
    return res.status(200).json({
      success: true,
      message: "Organization update request cancelled successfully.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};
