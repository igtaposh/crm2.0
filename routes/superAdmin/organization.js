import express from "express";
import { authenticate, super_admin_only } from "../../middlewares/auth.js";
import {
  accept_organization_update,
  create_organization,
  get_all_organizations,
  list_organization_update_requests,
  update_organization_status,
} from "../../controllers/superAdmin/organizations.js";

const router = express.Router();

router.post("/create", authenticate, super_admin_only, create_organization);

router.get("/all", authenticate, super_admin_only, get_all_organizations);

router.patch(
  "/update/profile/:id",
  authenticate,
  super_admin_only,
  accept_organization_update,
);

router.patch(
  "/update/status/:id",
  authenticate,
  super_admin_only,
  update_organization_status,
);

router.get(
  "/update/all",
  authenticate,
  super_admin_only,
  list_organization_update_requests,
);

export default router;
