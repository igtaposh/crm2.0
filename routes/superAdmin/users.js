import express from "express";
import { authenticate, super_admin_only } from "../../middlewares/auth.js";
import { create_admin_user } from "../../controllers/superAdmin/users.js";

const router = express.Router();

router.post("/create/:id", authenticate, super_admin_only, create_admin_user);

export default router;
