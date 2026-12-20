import express from "express";
import { authenticate, check_permission } from "../../middlewares/auth.js";
import {
  delete_term,
  create_term,
  get_term,
  list_active_terms,
  list_terms,
  update_term,
  update_term_status,
} from "../../controllers/masters/term.js";

const router = express.Router();

router.post(
  "/create",
  authenticate,
  check_permission("terms", "create"),
  create_term,
);

router.get("/all", authenticate, check_permission("terms", "read"), list_terms);
router.get(
  "/all/active",
  authenticate,
  check_permission("terms", "read"),
  list_active_terms,
);

router.get(
  "/me/:id",
  authenticate,
  check_permission("terms", "read"),
  get_term,
);
router.patch(
  "/update/:id",
  authenticate,
  check_permission("terms", "update"),
  update_term,
);
router.patch(
  "/update/status/:id",
  authenticate,
  check_permission("terms", "update"),
  update_term_status,
);

router.delete(
  "/delete/:id",
  authenticate,
  check_permission("terms", "delete"),
  delete_term,
);

export default router;
