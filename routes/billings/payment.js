import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  get_quary_payment_summary,
  list_payments,
  update_quary_payment,
} from "../../controllers/billings/payment.js";

const router = express.Router();

router.patch(
  "/create/:id",
  authenticate,
  check_permission("payments", "create"),
  check_permission("quaries", "update"),
  update_quary_payment,
);
router.get(
  "/all",
  authenticate,
  check_permission("payments", "read"),
  list_payments,
);
router.get(
  "/all/:quary_id",
  authenticate,
  check_permission("payments", "read"),
  get_quary_payment_summary,
);

export default router;
