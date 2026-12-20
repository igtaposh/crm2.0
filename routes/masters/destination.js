import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  delete_destination,
  create_destination,
  get_destination,
  list_destinations,
  update_destination,
  update_destination_status,
} from "../../controllers/masters/destination.js";

const router = express.Router();

router.post(
  "/create",
  authenticate,
  check_permission("destinations", "create"),
  create_destination,
);

router.get(
  "/all",
  authenticate,
  check_permission("destinations", "read"),
  list_destinations,
);

router.get(
  "/me/:id",
  authenticate,
  check_permission("destinations", "read"),
  get_destination,
);
router.patch(
  "/update/:id",
  authenticate,
  check_permission("destinations", "update"),
  update_destination,
);
router.patch(
  "/update/status/:id",
  authenticate,
  check_permission("destinations", "update"),
  update_destination_status,
);

router.delete(
  "/delete/:id",
  authenticate,
  check_permission("destinations", "delete"),
  delete_destination,
);

export default router;
