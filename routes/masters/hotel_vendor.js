import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  delete_hotel_vendor,
  create_hotel_vendor,
  get_hotel_vendor,
  list_hotel_vendors,
  update_hotel_vendor,
  update_hotel_vendor_status,
} from "../../controllers/masters/hotel_vendor.js";

const router = express.Router();

router.post(
  "/create",
  authenticate,
  check_permission("vendors", "create"),
  create_hotel_vendor,
);

router.get(
  "/all",
  authenticate,
  check_permission("vendors", "read"),
  list_hotel_vendors,
);

router.get(
  "/me/:id",
  authenticate,
  check_permission("vendors", "read"),
  get_hotel_vendor,
);
router.patch(
  "/update/:id",
  authenticate,
  check_permission("vendors", "update"),
  update_hotel_vendor,
);
router.patch(
  "/update/status/:id",
  authenticate,
  check_permission("vendors", "update"),
  update_hotel_vendor_status,
);

router.delete(
  "/delete/:id",
  authenticate,
  check_permission("vendors", "delete"),
  delete_hotel_vendor,
);

export default router;
