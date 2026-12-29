import pool from "../../config/db.js";
import { generateUniqueSlug } from "../../utils/generate_unique_slug.js";

export const create_client = async (req, res) => {
  const {
    client_type,
    name,
    company_name,
    email,
    phone,
    gstin,
    address,
    city,
    state,
    country,
    notes,
  } = req.body;

  const { organization_id, branch_id = null } = req.user;

  try {
    if (!name) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid name.",
      });
    }

    if (
      branch_id != null &&
      (typeof branch_id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          branch_id,
        ))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid branch ID.",
      });
    }

    if (
      client_type !== undefined &&
      !["individual", "agent", "corporate"].includes(client_type)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid client type.",
      });
    }

    if (typeof name !== "string" || !name.trim() || name.trim().length > 200) {
      return res.status(400).json({
        success: false,
        message: "Invalid client name.",
      });
    }

    if (
      company_name != null &&
      (typeof company_name !== "string" || company_name.trim().length > 200)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid company name.",
      });
    }

    if (
      email != null &&
      (typeof email !== "string" ||
        email.trim().length > 255 ||
        !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email.trim()))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid email address.",
      });
    }

    if (
      phone != null &&
      (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid phone number.",
      });
    }

    if (
      gstin != null &&
      (typeof gstin !== "string" ||
        !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(
          gstin.trim().toUpperCase(),
        ))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid GSTIN.",
      });
    }

    if (address != null && typeof address !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid address.",
      });
    }

    if (city != null && (typeof city !== "string" || city.trim().length > 150)) {
      return res.status(400).json({
        success: false,
        message: "Invalid city.",
      });
    }

    if (
      state != null && (typeof state !== "string" || state.trim().length > 100)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid state.",
      });
    }

    if (
      country !== undefined &&
      (typeof country !== "string" ||
        !country.trim() ||
        country.trim().length > 100)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid country.",
      });
    }

    if (notes != null && typeof notes !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid notes.",
      });
    }

    // Check branch
    if (branch_id) {
      const branch = await pool.query(
        `SELECT id FROM branches
         WHERE id = $1 AND organization_id = $2`,
        [branch_id, organization_id],
      );

      if (!branch.rowCount) {
        return res.status(400).json({
          success: false,
          message: "Invalid branch.",
        });
      }
    }

    const slug = await generateUniqueSlug({
      name: name,
      table: "clients",
      organization_id,
      branch_id,
    });

    const result = await pool.query(
      `INSERT INTO clients
       (
         organization_id,
         branch_id,
         client_type,
         name,
         slug,
         company_name,
         email,
         phone,
         gstin,
         address,
         city,
         state,
         country,
         notes, creator_id, creator_name
       )
       VALUES (
         $1, $2, $3, $4, $5, $6, $7,
         $8, $9, $10, $11, $12, $13, $14, $15, (SELECT name FROM users WHERE id = $15 AND organization_id = $1))
       RETURNING *`,
      [
        organization_id,
        branch_id || null,
        client_type || "individual",
        name.trim(),
        slug,
        company_name?.trim() || null,
        email?.trim().toLowerCase() || null,
        phone || null,
        gstin?.trim().toUpperCase() || null,
        address?.trim() || null,
        city?.trim() || null,
        state?.trim() || null,
        country?.trim().toLowerCase() || "india",
        notes || null,
        req.user.id,
      ],
    );

    return res.status(201).json({
      success: true,
      message: "Client created successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_clients = async (req, res) => {
  const organization_id = req.user.organization_id;

  try {
    const result = await pool.query(
      `SELECT
         c.*,
         b.branch_name
       FROM active_clients c
       LEFT JOIN branches b ON b.id = c.branch_id
         AND b.organization_id = c.organization_id
       WHERE c.organization_id = $1
         AND ($2::uuid IS NULL OR c.branch_id IS NULL OR c.branch_id=$2)
       ORDER BY c.created_at DESC`,
      [organization_id, req.user.branch_id],
    );

    return res.status(200).json({
      success: true,
      message: "Clients fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const get_client = async (req, res) => {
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
        message: "Invalid client ID.",
      });
    }

    const result = await pool.query(
      `SELECT
         c.*,
         b.branch_name
       FROM active_clients c
       LEFT JOIN branches b ON b.id = c.branch_id
         AND b.organization_id = c.organization_id
       WHERE c.id = $1 AND c.organization_id = $2
         AND ($3::uuid IS NULL OR c.branch_id IS NULL OR c.branch_id=$3)`,
      [id, organization_id, req.user.branch_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Client not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Client fetched successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_clients_by_type = async (req, res) => {
  const { client_type } = req.params;

  const organization_id = req.user.organization_id;

  try {
    if (!["individual", "agent", "corporate"].includes(client_type)) {
      return res.status(400).json({
        success: false,
        message: "Invalid client type.",
      });
    }

    const result = await pool.query(
      `SELECT
         c.*,
         b.branch_name
       FROM active_clients c
       LEFT JOIN branches b ON b.id = c.branch_id
         AND b.organization_id = c.organization_id
       WHERE c.organization_id = $1
       AND c.client_type = $2
         AND ($3::uuid IS NULL OR c.branch_id IS NULL OR c.branch_id=$3)
       ORDER BY c.created_at DESC`,
      [organization_id, client_type, req.user.branch_id],
    );

    return res.status(200).json({
      success: true,
      message: "Clients fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const list_active_clients = async (req, res) => {
  const organization_id = req.user.organization_id;

  try {
    const result = await pool.query(
      `SELECT
         id,
         branch_id,
         client_type,
         name,
         company_name,
         email,
         phone,
         gstin,
         city,
         state
       FROM active_clients
       WHERE organization_id = $1
         AND ($2::uuid IS NULL OR branch_id IS NULL OR branch_id=$2)
       AND status = 'active'
       ORDER BY name ASC`,
      [organization_id, req.user.branch_id],
    );

    return res.status(200).json({
      success: true,
      message: "Active clients fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const search_clients = async (req, res) => {
  const { search } = req.query;

  const organization_id = req.user.organization_id;

  try {
    if (
      typeof search !== "string" ||
      !search.trim() ||
      search.trim().length > 255
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid search value.",
      });
    }

    const result = await pool.query(
      `SELECT
         id,
         branch_id,
         client_type,
         name,
         company_name,
         email,
         phone,
         gstin,
         city,
         state,
         status
       FROM active_clients
       WHERE organization_id = $1
       AND status = 'active'
         AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id=$3)
       AND (
         name ILIKE $2
         OR company_name ILIKE $2
         OR email ILIKE $2
         OR phone ILIKE $2
         OR gstin ILIKE $2
       )
       ORDER BY name ASC
       LIMIT 50`,
      [organization_id, `%${search.trim()}%`, req.user.branch_id],
    );

    return res.status(200).json({
      success: true,
      message: "Clients fetched successfully.",
      data: result.rows,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_client = async (req, res) => {
  const { id } = req.params;
  let { branch_id } = req.body;

  const {
    client_type,
    name,
    company_name,
    email,
    phone,
    gstin,
    address,
    city,
    state,
    country,
    notes,
  } = req.body;

  const organization_id = req.user.organization_id;
  if (req.user.branch_id) {
    if (branch_id && branch_id !== req.user.branch_id)
      return res.status(403).json({ success: false, message: "Branch access denied." });
    branch_id = req.user.branch_id;
  }

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid client ID.",
      });
    }

    if (!name) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields.",
      });
    }

    if (
      branch_id != null &&
      (typeof branch_id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          branch_id,
        ))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid branch ID.",
      });
    }

    if (!["individual", "agent", "corporate"].includes(client_type)) {
      return res.status(400).json({
        success: false,
        message: "Invalid client type.",
      });
    }

    if (typeof name !== "string" || !name.trim() || name.trim().length > 200) {
      return res.status(400).json({
        success: false,
        message: "Invalid client name.",
      });
    }

    if (
      company_name != null &&
      (typeof company_name !== "string" || company_name.trim().length > 200)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid company name.",
      });
    }

    if (
      email != null &&
      (typeof email !== "string" ||
        email.trim().length > 255 ||
        !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email.trim()))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid email address.",
      });
    }

    if (
      phone != null &&
      (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid phone number.",
      });
    }

    if (
      gstin != null &&
      (typeof gstin !== "string" ||
        !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(
          gstin.trim().toUpperCase(),
        ))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid GSTIN.",
      });
    }

    if (address != null && typeof address !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid address.",
      });
    }

    if (city != null && (typeof city !== "string" || city.trim().length > 150)) {
      return res.status(400).json({
        success: false,
        message: "Invalid city.",
      });
    }

    if (
      state != null && (typeof state !== "string" || state.trim().length > 100)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid state.",
      });
    }

    if (
      country !== undefined &&
      (typeof country !== "string" ||
        !country.trim() ||
        country.trim().length > 100)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid country.",
      });
    }

    if (notes != null && typeof notes !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid notes.",
      });
    }

    // Check existing client
    const client = await pool.query(
      `SELECT id, name, slug, branch_id
       FROM active_clients
       WHERE id = $1 AND organization_id = $2
         AND ($3::uuid IS NULL OR branch_id = $3)`,
      [id, organization_id, req.user.branch_id],
    );

    if (!client.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Client not found.",
      });
    }

    if (branch_id === undefined) branch_id = client.rows[0].branch_id;

    // Check branch
    if (branch_id) {
      const branch = await pool.query(
        `SELECT id FROM branches
         WHERE id = $1 AND organization_id = $2`,
        [branch_id, organization_id],
      );

      if (!branch.rowCount) {
        return res.status(400).json({
          success: false,
          message: "Invalid branch.",
        });
      }
    }

    // Generate slug if name or branch changes
    let slug = client.rows[0].slug;

    if (
      client.rows[0].name !== name.trim() ||
      client.rows[0].branch_id !== (branch_id || null)
    ) {
      slug = await generateUniqueSlug({
        name: name,
        table: "clients",
        organization_id,
        branch_id,
      });
    }

    const result = await pool.query(
      `UPDATE active_clients SET
         branch_id = $1,
         client_type = $2,
         name = $3,
         slug = $4,
         company_name = $5,
         email = $6,
         phone = $7,
         gstin = $8,
         address = $9,
         city = $10,
         state = $11,
         country = $12,
         notes = $13,
         updated_at = NOW()
       WHERE id = $14 AND organization_id = $15
         AND ($16::uuid IS NULL OR branch_id = $16)
       RETURNING *`,
      [
        branch_id || null,
        client_type,
        name.trim(),
        slug,
        company_name?.trim() || null,
        email?.trim().toLowerCase() || null,
        phone || null,
        gstin?.trim().toUpperCase() || null,
        address?.trim() || null,
        city?.trim() || null,
        state?.trim() || null,
        country?.trim().toLowerCase() || "india",
        notes || null,
        id,
        organization_id,
        req.user.branch_id,
      ],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Client not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Client updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const update_client_status = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  const organization_id = req.user.organization_id;

  try {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid client ID.",
      });
    }

    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid client status.",
      });
    }

    const result = await pool.query(
      `UPDATE active_clients SET
         status = $1,
         updated_at = NOW()
       WHERE id = $2 AND organization_id = $3
         AND ($4::uuid IS NULL OR branch_id = $4)
       RETURNING *`,
      [status, id, organization_id, req.user.branch_id],
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Client not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Client status updated successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error." });
  }
};

export const delete_client = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE clients SET deleted_at = NOW()
       WHERE deleted_at IS NULL AND id = $1 AND organization_id = $2
       AND ($3::uuid IS NULL OR branch_id = $3)
       RETURNING *`,
      [id, req.user.organization_id, req.user.branch_id],
    );
    if (!result.rowCount) {
      return res
        .status(404)
        .json({ success: false, message: "Client not found." });
    }
    return res
      .status(200)
      .json({ success: true, message: "Client deleted successfully." });
  } catch (error) {
    if (error.code === "22P02")
      return res
        .status(400)
        .json({ success: false, message: "Invalid client ID." });
    if (error.code === "23503")
      return res
        .status(409)
        .json({ success: false, message: "This client is still in use." });
    return res
      .status(500)
      .json({ success: false, message: "Could not delete this client." });
  }
};
