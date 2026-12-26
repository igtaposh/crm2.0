import { getPlanner } from "../../controllers/quaries/planner.js";
import { queryOptions } from "../../controllers/form_options.js";
import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  delete_quary,
  discard_quary,
  assign_quary,
  assign_quary_itinerary,
  create_quary,
  get_quary,
  list_client_quaries,
  list_my_quaries,
  list_quaries,
  update_quary,
  update_quary_price,
  update_quary_status,
} from "../../controllers/quaries/quary.js";

const router = express.Router();
router.get(
  "/planner/:id",
  authenticate,
  check_permission("quaries", "read", "create"),
  getPlanner,
);
router.get(
  "/form-options",
  authenticate,
  check_permission("quaries", "create", "update"),
  queryOptions,
);

router.post(
  "/create",
  authenticate,
  check_permission("quaries", "create"),
  create_quary,
);
router.get(
  "/all",
  authenticate,
  check_permission("quaries", "read"),
  list_quaries,
);
router.get(
  "/all/me",
  authenticate,
  check_permission("quaries", "read"),
  list_my_quaries,
);
router.get(
  "/all/:client_id",
  authenticate,
  check_permission("quaries", "read"),
  list_client_quaries,
);
router.get(
  "/me/:id",
  authenticate,
  check_permission("quaries", "read"),
  get_quary,
);
router.patch(
  "/update/:id",
  authenticate,
  check_permission("quaries", "update"),
  update_quary,
);
router.patch(
  "/assign/:id",
  authenticate,
  check_permission("quaries", "update"),
  assign_quary,
);
router.patch(
  "/assign/itinerary/:id",
  authenticate,
  check_permission("quaries", "update"),
  assign_quary_itinerary,
);
router.patch(
  "/update/status/:id",
  authenticate,
  check_permission("quaries", "update"),
  update_quary_status,
);
router.patch(
  "/update/price/:id",
  authenticate,
  check_permission("quaries", "update"),
  update_quary_price,
);

router.delete(
  "/delete/:id",
  authenticate,
  check_permission("quaries", "delete"),
  delete_quary,
);
router.delete(
  "/discard/:id",
  authenticate,
  check_permission("quaries", "delete"),
  discard_quary,
);

export default router;
