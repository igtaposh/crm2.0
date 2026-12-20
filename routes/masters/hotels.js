import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  delete_hotel,
  create_hotel,
  list_hotels,
  list_hotels_by_destination,
  list_hotels_by_vendor,
  update_hotel,
  update_hotel_price,
  update_hotel_status,
} from "../../controllers/masters/hotel.js";

const router = express.Router();

router.post(
  "/create",
  authenticate,
  check_permission("hotels", "create"),
  create_hotel,
);

router.get(
  "/all",
  authenticate,
  check_permission("hotels", "read"),
  list_hotels,
);
router.get(
  "/all/destination/:id",
  authenticate,
  check_permission("hotels", "read"),
  list_hotels_by_destination,
);
router.get(
  "/all/vendor/:id",
  authenticate,
  check_permission("hotels", "read"),
  list_hotels_by_vendor,
);

router.patch(
  "/update/:id",
  authenticate,
  check_permission("hotels", "update"),
  update_hotel,
);
router.patch(
  "/update/status/:id",
  authenticate,
  check_permission("hotels", "update"),
  update_hotel_status,
);
router.patch(
  "/update/price/:id",
  authenticate,
  check_permission("hotels", "update"),
  update_hotel_price,
);

router.delete(
  "/delete/:id",
  authenticate,
  check_permission("hotels", "delete"),
  delete_hotel,
);

export default router;
