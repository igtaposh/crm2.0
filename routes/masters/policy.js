import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  delete_policy,
  create_policy,
  get_policy,
  list_active_policies,
  list_policies,
  update_policy,
  update_policy_status,
} from "../../controllers/masters/policy.js";

const router = express.Router();

router.post(
  "/create",
  authenticate,
  check_permission("policies", "create"),
  create_policy,
);

router.get(
  "/all",
  authenticate,
  check_permission("policies", "read"),
  list_policies,
);
router.get(
  "/all/active",
  authenticate,
  check_permission("policies", "read"),
  list_active_policies,
);

router.get(
  "/me/:id",
  authenticate,
  check_permission("policies", "read"),
  get_policy,
);
router.patch(
  "/update/:id",
  authenticate,
  check_permission("policies", "update"),
  update_policy,
);
router.patch(
  "/update/status/:id",
  authenticate,
  check_permission("policies", "update"),
  update_policy_status,
);

router.delete(
  "/delete/:id",
  authenticate,
  check_permission("policies", "delete"),
  delete_policy,
);

export default router;
