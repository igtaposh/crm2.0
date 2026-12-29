import express from "express";
import {
  get_whatsapp_history,
  list_whatsapp_templates,
  preview_whatsapp_template_message,
  queue_whatsapp_template_message,
} from "../controllers/whatsapp.js";
import { authenticate, check_permission } from "../middlewares/auth.js";

const router = express.Router();

router.get(
  "/templates",
  authenticate,
  check_permission("quaries", "read"),
  list_whatsapp_templates,
);

router.get(
  "/history/:quary_id",
  authenticate,
  check_permission("quaries", "read"),
  get_whatsapp_history,
);

router.post(
  "/preview",
  authenticate,
  check_permission("quaries", "read"),
  preview_whatsapp_template_message,
);

router.post(
  "/send",
  authenticate,
  check_permission("quaries", "update"),
  queue_whatsapp_template_message,
);

export default router;
