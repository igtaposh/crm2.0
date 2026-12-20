import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  delete_client,
  create_client,
  get_client,
  list_active_clients,
  list_clients,
  list_clients_by_type,
  search_clients,
  update_client,
  update_client_status,
} from "../../controllers/masters/client.js";

const router = express.Router();

router.post(
  "/create",
  authenticate,
  check_permission("clients", "create"),
  create_client,
);

router.get(
  "/all",
  authenticate,
  check_permission("clients", "read"),
  list_clients,
);

router.get(
  "/me/:id",
  authenticate,
  check_permission("clients", "read"),
  get_client,
);
router.get(
  "/all/active",
  authenticate,
  check_permission("clients", "read"),
  list_active_clients,
);
router.get(
  "/all/search",
  authenticate,
  check_permission("clients", "read"),
  search_clients,
);
router.get(
  "/all/:client_type",
  authenticate,
  check_permission("clients", "read"),
  list_clients_by_type,
);
router.patch(
  "/update/:id",
  authenticate,
  check_permission("clients", "update"),
  update_client,
);
router.patch(
  "/update/status/:id",
  authenticate,
  check_permission("clients", "update"),
  update_client_status,
);

router.delete(
  "/delete/:id",
  authenticate,
  check_permission("clients", "delete"),
  delete_client,
);

export default router;
