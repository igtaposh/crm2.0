import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  create_itinerary_day,
  get_itinerary_day,
  list_itinerary_days,
  update_itinerary_day,
} from "../../controllers/itineraries/days.js";

const router = express.Router();

router.post(
  "/create",
  authenticate,
  check_permission("itineraries", "create"),
  create_itinerary_day,
);
router.get(
  "/all/:id",
  authenticate,
  check_permission("itineraries", "read"),
  list_itinerary_days,
);
router.get(
  "/me/:id",
  authenticate,
  check_permission("itineraries", "read"),
  get_itinerary_day,
);
router.patch(
  "/update/:id",
  authenticate,
  check_permission("itineraries", "update"),
  update_itinerary_day,
);

export default router;
