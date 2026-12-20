import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  list_bookings,
  create_booking,
  resend_message,
  download_document,
  manual_document,
  renew_request,
  supplier_response,
} from "../../controllers/quaries/bookings.js";

const router = express.Router();
router.get("/document/:token", download_document);
router.get("/respond/:token", supplier_response);
router.post("/respond/:token", supplier_response);
router.use(authenticate, check_permission("quaries", "read"));
router.get("/:id", list_bookings);
router.get("/:id/file/:message_id", manual_document);
router.post("/:id", check_permission("bookings", "create"), create_booking);
router.post(
  "/:id/renew/:booking_id",
  check_permission("bookings", "create"),
  renew_request,
);
router.post(
  "/:id/retry/:message_id",
  check_permission("bookings", "create"),
  resend_message,
);
export default router;
