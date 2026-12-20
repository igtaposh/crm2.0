import {
  listRoles,
  listPermissions,
  saveRole,
  deleteRole,
  roleOptions,
  changeRole,
} from "../../controllers/users/roles.js";
import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  delete_user,
  create_user,
  list_user_profile,
  list_users,
  reset_user_password,
  sent_email_verification_otp,
  update_email,
  update_employee_status,
  update_user_profile,
  user_login,
  user_logout,
  verify_user_email,
} from "../../controllers/users/user.js";
import {
  login_limiter,
  send_otp_limiter,
  verify_otp_limiter,
} from "../../middlewares/rate_limiter.js";

const router = express.Router();

router.post("/login", login_limiter(), user_login);

router.get("/logout", authenticate, user_logout);

router.patch("/update/profile", authenticate, update_user_profile);

router.patch("/update/email", authenticate, update_email);

router.post("/otp/sent", send_otp_limiter(), sent_email_verification_otp);

router.patch("/otp/verify", verify_otp_limiter(), verify_user_email);

router.patch("/reset/password", reset_user_password);
router.get(
  "/roles",
  authenticate,
  check_permission("roles", "read"),
  listRoles,
);
router.get(
  "/role-options",
  authenticate,
  check_permission("users", "create", "update"),
  roleOptions,
);
router.get(
  "/permissions",
  authenticate,
  check_permission("roles", "read", "create", "update"),
  listPermissions,
);
router.post(
  "/roles",
  authenticate,
  check_permission("roles", "create"),
  saveRole,
);
router.patch(
  "/roles/:id",
  authenticate,
  check_permission("roles", "update"),
  saveRole,
);
router.delete(
  "/roles/:id",
  authenticate,
  check_permission("roles", "delete"),
  deleteRole,
);
router.patch(
  "/role/:id",
  authenticate,
  check_permission("users", "update"),
  changeRole,
);
router.get("/me", authenticate, list_user_profile);

router.post(
  "/create",
  authenticate,
  check_permission("users", "create"),
  create_user,
);

router.get("/all", authenticate, check_permission("users", "read"), list_users);

router.post(
  "/update/status/:id",
  authenticate,
  check_permission("users", "update"),
  update_employee_status,
);

router.delete(
  "/delete/:id",
  authenticate,
  check_permission("users", "delete"),
  delete_user,
);

export default router;
