import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  get_client_invoices,
  download_invoice_pdf,
  get_invoice,
  get_invoice_by_payment_no,
  get_quary_invoices,
  list_invoices,
} from "../../controllers/billings/invoice.js";

const router = express.Router();

router.get(
  "/all",
  authenticate,
  check_permission("invoices", "read"),
  list_invoices,
);

router.get(
  "/me/:id",
  authenticate,
  check_permission("invoices", "read"),
  get_invoice,
);

router.get(
  "/download/:id",
  authenticate,
  check_permission("invoices", "read"),
  download_invoice_pdf,
);

router.get(
  "/payment/:payment_no",
  authenticate,
  check_permission("invoices", "read"),
  get_invoice_by_payment_no,
);
router.get(
  "/quary/:quary_id",
  authenticate,
  check_permission("invoices", "read"),
  get_quary_invoices,
);
router.get(
  "/client/:client_id",
  authenticate,
  check_permission("invoices", "read"),
  get_client_invoices,
);

export default router;
