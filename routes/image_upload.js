import express from "express";
import { rateLimit } from "express-rate-limit";
import { authenticate } from "../middlewares/auth.js";
import { authorize_upload, sign_upload } from "../controllers/image_upload.js";

const router = express.Router();
router.post(
  "/signature",
  authenticate,
  rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 40,
    keyGenerator: (req) => req.user.id,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many uploads. Please try again later.",
    },
  }),
  authorize_upload,
  sign_upload,
);
export default router;
