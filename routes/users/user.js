import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  create_user,
  list_user_profile,
  list_permissions,
  list_users,
  reset_user_password,
  sent_email_verification_otp,
  update_email,
  update_employee_status,
  update_user_profile,
  user_login,
  user_logout,
  verify_user_email,
  create_permission,
  delete_permission,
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
  "/permissions",
  authenticate,
  check_permission("permissions", "read"),
  list_permissions,
);
router.post(
  "/permission/create",
  authenticate,
  check_permission("permissions", "create"),
  create_permission,
);
router.delete(
  "/permission/delete/:id",
  authenticate,
  check_permission("permissions", "delete"),
  delete_permission,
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

export default router;
