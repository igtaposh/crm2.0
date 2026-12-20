import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  delete_transport_operator,
  create_transport_operator,
  get_transport_operator,
  list_transport_operators,
  update_transport_operator,
  update_transport_operator_status,
} from "../../controllers/masters/transport_operator.js";

const router = express.Router();

router.post(
  "/create",
  authenticate,
  check_permission("transports", "create"),
  create_transport_operator,
);

router.get(
  "/all",
  authenticate,
  check_permission("transports", "read"),
  list_transport_operators,
);

router.get(
  "/me/:id",
  authenticate,
  check_permission("transports", "read"),
  get_transport_operator,
);
router.patch(
  "/update/:id",
  authenticate,
  check_permission("transports", "update"),
  update_transport_operator,
);
router.patch(
  "/update/status/:id",
  authenticate,
  check_permission("transports", "update"),
  update_transport_operator_status,
);

router.delete(
  "/delete/:id",
  authenticate,
  check_permission("transports", "delete"),
  delete_transport_operator,
);

export default router;
