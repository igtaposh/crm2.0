import { itineraryOptions } from "../../controllers/form_options.js";
import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  delete_itinerary,
  create_itinerary,
  get_itinerary,
  list_itineraries,
  list_itineraries_by_destination,
  update_itinerary,
  update_itinerary_price,
  update_itinerary_status,
} from "../../controllers/itineraries/itinerary.js";

const router = express.Router();
router.get(
  "/form-options",
  authenticate,
  check_permission("itineraries", "create", "update"),
  itineraryOptions,
);

router.post(
  "/create",
  authenticate,
  check_permission("itineraries", "create"),
  create_itinerary,
);
router.get(
  "/all",
  authenticate,
  check_permission("itineraries", "read"),
  list_itineraries,
);
router.get(
  "/all/destination/:id",
  authenticate,
  check_permission("itineraries", "read"),
  list_itineraries_by_destination,
);
router.get(
  "/me/:id",
  authenticate,
  check_permission("itineraries", "read"),
  get_itinerary,
);
router.patch(
  "/update/:id",
  authenticate,
  check_permission("itineraries", "update"),
  update_itinerary,
);
router.patch(
  "/update/price/:id",
  authenticate,
  check_permission("itineraries", "update"),
  update_itinerary_price,
);
router.patch(
  "/update/status/:id",
  authenticate,
  check_permission("itineraries", "update"),
  update_itinerary_status,
);

router.delete(
  "/delete/:id",
  authenticate,
  check_permission("itineraries", "delete"),
  delete_itinerary,
);

export default router;
