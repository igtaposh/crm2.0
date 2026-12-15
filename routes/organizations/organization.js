import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  cancel_request_organization_update,
  list_my_organization_update_requests,
  list_organization_profile,
  request_organization_update,
} from "../../controllers/organizations/organization.js";

const router = express.Router();

router.get("/me", authenticate, list_organization_profile);

router.post(
  "/update/request",
  authenticate,
  check_permission("organization", "update"),
  request_organization_update,
);

router.post(
  "/update/request/all",
  authenticate,
  check_permission("organization", "update"),
  list_my_organization_update_requests,
);
router.patch(
  "/update/request/cancel/:id",
  authenticate,
  check_permission("organization", "update"),
  cancel_request_organization_update,
);

export default router;
