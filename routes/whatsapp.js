import express from "express";
import { queue_whatsapp_template_message } from "../controllers/whatsapp.js";
import { authenticate, check_permission } from "../middlewares/auth.js";

const router = express.Router();

router.post(
  "/send",
  authenticate,
  check_permission("quaries", "update"),
  queue_whatsapp_template_message,
);

export default router;
