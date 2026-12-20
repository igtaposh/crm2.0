import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import pool, { initializeDatabase } from "./config/db.js";
import { start_email_worker } from "./utils/email_worker.js";
import imageRoutes from "./routes/image_upload.js";
import { start_image_cleanup } from "./utils/image_cleanup.js";

import adminRoutes from "./routes/superAdmin/auth.js";
import adminOrganizationRoutes from "./routes/superAdmin/organization.js";
import adminUserRoutes from "./routes/superAdmin/users.js";
import userRoutes from "./routes/users/user.js";
import organizationRoutes from "./routes/organizations/organization.js";
import destinationRoutes from "./routes/masters/destination.js";
import clientRoutes from "./routes/masters/client.js";
import hotelRoutes from "./routes/masters/hotels.js";
import hotelVendorRoutes from "./routes/masters/hotel_vendor.js";
import policyRoutes from "./routes/masters/policy.js";
import termRoutes from "./routes/masters/term.js";
import transportOperatorRoutes from "./routes/masters/transport_operator.js";
import transportRoutes from "./routes/masters/transport.js";
import itineraryRoutes from "./routes/itineraries/itinerary.js";
import dayRoutes from "./routes/itineraries/days.js";
import invoiceRoutes from "./routes/billings/invoice.js";
import paymentRoutes from "./routes/billings/payment.js";
import branchRoutes from "./routes/branches/branch.js";
import bookingRoutes from "./routes/quaries/bookings.js";
import { whatsapp_webhook } from "./controllers/quaries/whatsapp_webhook.js";
import { mirror_email } from "./utils/whatsapp_worker.js";
import quaryRoutes from "./routes/quaries/quary.js";

const app = express();

const PORT = Number(process.env.PORT || 3000);

app.disable("x-powered-by");

app.use(helmet());

const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:3001")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        origin ===
          (
            process.env.BOOKING_PUBLIC_URL || "http://localhost:" + PORT
          ).replace(/\/$/, "")
      ) {
        return callback(null, true);
      }

      const error = new Error("Origin not allowed.");
      error.status = 403;

      return callback(error);
    },

    credentials: true,

    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],

    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-CSRF-Token",
      "Idempotency-Key",
      "X-CRM",
    ],
  }),
);

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,

  limit: 300,

  standardHeaders: "draft-7",

  legacyHeaders: false,

  message: {
    success: false,
    message: "Too many requests. Please try again later.",
  },
});

app.use("/api", apiLimiter);

app.get("/api/whatsapp/webhook", whatsapp_webhook);
app.post(
  "/api/whatsapp/webhook",
  express.raw({ type: "application/json" }),
  whatsapp_webhook,
);
app.use(express.json({ limit: "1mb" }));

app.use(
  express.urlencoded({
    extended: true,
    limit: "1mb",
  }),
);

app.use(cookieParser());
app.use((req, res, next) => {
  req.body ??= {};
  next();
});

app.get("/api/health", async (req, res) => {
  return res.status(200).json({
    success: true,
    message: "Server is healthy.",
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/admin", adminRoutes);
app.use("/api/admin/organization", adminOrganizationRoutes);
app.use("/api/admin/user", adminUserRoutes);
app.use("/api/images", imageRoutes);
app.use("/api/user", userRoutes);
app.use("/api/organization", organizationRoutes);
app.use("/api/destination", destinationRoutes);
app.use("/api/client", clientRoutes);
app.use("/api/hotel-vendor", hotelVendorRoutes);
app.use("/api/hotel", hotelRoutes);
app.use("/api/policy", policyRoutes);
app.use("/api/term", termRoutes);
app.use("/api/transport-operator", transportOperatorRoutes);
app.use("/api/transport", transportRoutes);
app.use("/api/branch", branchRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/invoice", invoiceRoutes);
app.use("/api/day", dayRoutes);
app.use("/api/itinerary", itineraryRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/quary", quaryRoutes);

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status || 500;
  return res.status(status).json({
    success: false,
    message:
      status === 500
        ? "Internal server error."
        : "Invalid or disallowed request.",
  });
});

const start_server = async () => {
  try {
    await pool.query("SELECT 1");

    console.log("database connected.");

    await initializeDatabase();
    start_email_worker();
    mirror_email();
    start_image_cleanup();

    app.listen(PORT, () => {
      console.log(`Server listening on port ${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);
    await pool.end();
    process.exit(1);
  }
};

start_server();
