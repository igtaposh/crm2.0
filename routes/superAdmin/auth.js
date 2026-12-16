import express from "express";
import {
  login_limiter,
  send_otp_limiter,
  verify_otp_limiter,
} from "../../middlewares/rate_limiter.js";
import {
  reset_super_admin_password,
  sent_super_admin_password_reset_otp,
  super_admin_login,
  super_admin_logout,
  update_super_admin_password,
  update_super_admin_profile,
  verify_super_admin_password_reset_otp,
} from "../../controllers/superAdmin/auth.js";
import { authenticate, super_admin_only } from "../../middlewares/auth.js";

const router = express.Router();

router.post("/login", login_limiter(), super_admin_login);

router.get("/me", authenticate, super_admin_only, (req, res) => {
  return res.json({ success: true, data: req.user });
});

router.post("/logout", authenticate, super_admin_only, super_admin_logout);

router.patch(
  "/update/profile",
  authenticate,
  super_admin_only,
  update_super_admin_profile,
);

router.patch(
  "/otp/password",
  authenticate,
  super_admin_only,
  update_super_admin_password,
);

router.post(
  "/password-reset/send-otp",
  send_otp_limiter(),
  sent_super_admin_password_reset_otp,
);

router.post(
  "/password-reset/verify-otp",
  verify_otp_limiter(),
  verify_super_admin_password_reset_otp,
);

router.patch("/password-reset", reset_super_admin_password);

export default router;
