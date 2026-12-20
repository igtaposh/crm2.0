import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  delete_transport,
  create_transport,
  get_transport,
  list_transports,
  list_transports_by_operator,
  update_transport,
  update_transport_price,
  update_transport_status,
} from "../../controllers/masters/transport.js";

const router = express.Router();

router.post(
  "/create",
  authenticate,
  check_permission("transports", "create"),
  create_transport,
);

router.get(
  "/me/:id",
  authenticate,
  check_permission("transports", "read"),
  get_transport,
);
router.get(
  "/all",
  authenticate,
  check_permission("transports", "read"),
  list_transports,
);
router.get(
  "/all/operator/:id",
  authenticate,
  check_permission("transports", "read"),
  list_transports_by_operator,
);

router.patch(
  "/update/:id",
  authenticate,
  check_permission("transports", "update"),
  update_transport,
);
router.patch(
  "/update/status/:id",
  authenticate,
  check_permission("transports", "update"),
  update_transport_status,
);
router.patch(
  "/update/price/:id",
  authenticate,
  check_permission("transports", "update"),
  update_transport_price,
);

router.delete(
  "/delete/:id",
  authenticate,
  check_permission("transports", "delete"),
  delete_transport,
);

export default router;
