import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";

import {
  create_branch,
  list_branch_profile,
  list_branches,
  update_branch_data,
  update_branch_status,
} from "../../controllers/branches/branch.js";

const router = express.Router();

router.post(
  "/create",
  authenticate,
  check_permission("branches", "create"),
  create_branch,
);

router.get(
  "/all",
  authenticate,
  check_permission("branches", "read"),
  list_branches,
);

router.get("/me/:id", authenticate, list_branch_profile);

router.patch(
  "/update/:id",
  authenticate,
  check_permission("branches", "update"),
  update_branch_data,
);
router.patch(
  "/update/status/:id",
  authenticate,
  check_permission("branches", "update"),
  update_branch_status,
);

export default router;
