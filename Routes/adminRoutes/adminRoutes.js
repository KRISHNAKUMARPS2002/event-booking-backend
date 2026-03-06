// Routes/adminRoutes/adminRoutes.js
import express from "express";
import { adminLogin } from "../../controller/adminController.js";
import { getDashboardStats } from "../../controller/adminDashboardController.js";
import {
  getAllUsers,
  toggleUserStatus,
  sendEmailToUser,
} from "../../controller/adminUserController.js";
import { getAllPayments } from "../../controller/adminPaymentController.js";

const router = express.Router();

// POST /api/admin/login
router.post("/login", adminLogin);

// GET /api/admin/dashboard
router.get("/dashboard", getDashboardStats);

// User Management Routes
router.get("/users", getAllUsers);
router.put("/users/:userId/toggle-status", toggleUserStatus);
router.post("/users/send-email", sendEmailToUser);

// Payment Route
router.get("/payments", getAllPayments);

export default router;
